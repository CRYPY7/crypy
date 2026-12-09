import { type NextRequest } from "next/server";
import { z } from "zod";
import { PREVIEW_ROWS, unlockCredits } from "@/lib/holder-snapshot/replay";
import { sameOrigin } from "@/server/auth/request";
import { cancelSnapshot, claimRefund, snapshotFor, unlockSnapshot } from "@/server/holder-snapshot/service";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess, returnUse } from "@/server/plans/access";
import { returnScanCredits, takeScanCredits } from "@/server/plans/credits";
import { recordUsage } from "@/server/plans/usage";
import { accountLimiter, clientKey, scanPollLimiter } from "@/server/rate-limit";

const MAX_PAGE = 2_000;
const query = z.object({
  offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(500),
});

/**
 * GET /api/v1/holder-snapshots/{id}?offset&limit — the snapshot's progress, or when done its summary and rows. Without
 * the full list (Pro, or unlocked with credits) only the 50 largest holders are sent, with what unlocking costs, and
 * no holder charts.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limit = scanPollLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { id } = await params;
  const q = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!/^[0-9a-f]{32}$/.test(id) || !q.success) return fail("INVALID_INPUT");
  const access = await requestAccess(request);
  const job = snapshotFor(id, access.subject);
  if (!job) return fail("NOT_FOUND");
  const base = { id: job.id, chain: job.chain, token: job.token, block: job.block.toString(), status: job.status };
  if (job.status === "queued" || job.status === "running") {
    // Task 8b: what the page needs for a progress bar and the time left (worked out in the browser).
    return ok(
      {
        ...base,
        transfers: job.transfers,
        pages: job.pages,
        estimate: job.estimate,
        startedAt: job.startedAt,
        // Transfers read by an earlier attempt that this run carried on from.
        carried: job.carried,
        now: Date.now(),
      },
      { sources: [] },
    );
  }
  if (job.status === "failed") {
    // Not the token's doing: the person's daily snapshot is given back once.
    if (claimRefund(job, access.subject)) await returnUse(access.subject, "holder-snapshot").catch(() => {});
    return ok({ ...base, error: job.error }, { sources: [] });
  }
  const result = job.result!;
  const unlocked = access.limits.fullHolderLists || job.unlocked.has(access.subject);
  const rows = unlocked
    ? result.rows.slice(q.data.offset, q.data.offset + q.data.limit)
    : result.rows.slice(0, Math.min(PREVIEW_ROWS, access.limits.topHolders));
  return ok(
    {
      ...base,
      transfers: job.transfers,
      token: result.token,
      summary: result.summary,
      checked: result.checked,
      unlocked,
      unlockCredits: unlockCredits(result.summary.holders),
      tier: access.tier,
      scanCredits: access.scanCredits,
      offset: unlocked ? q.data.offset : 0,
      rows,
      // Holder charts come with the full list (Pro, or unlocked with credits); the headline numbers above stay free.
      charts: unlocked ? result.charts : null,
    },
    { sources: ["alchemy-transfers", "on-chain"] },
  );
}

const body = z.object({ action: z.enum(["unlock", "cancel"]) });

/**
 * POST /api/v1/holder-snapshots/{id} {action: "cancel"} — stops following a waiting or running snapshot (it stops when
 * nobody follows it) and gives the daily snapshot back: a cancelled run is never counted (task 8b).
 *
 * POST /api/v1/holder-snapshots/{id} {action: "unlock"} — the full holder list for a signed-in person without Pro, for
 * 1 scan credit per 100 holders. Refusals: "sign-in", "credits" (with how many are needed), "not-ready".
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { id } = await params;
  const parsed = body.safeParse(await readBodyJson(request, 200));
  if (!/^[0-9a-f]{32}$/.test(id) || !parsed.success) return fail("INVALID_INPUT");
  const access = await requestAccess(request);
  const job = snapshotFor(id, access.subject);
  if (!job) return fail("NOT_FOUND");
  if (parsed.data.action === "cancel") {
    if (cancelSnapshot(job, access.subject)) await returnUse(access.subject, "holder-snapshot").catch(() => {});
    return ok({ cancelled: true }, { sources: [] });
  }
  if (job.status !== "done" || !job.result) return ok({ refused: "not-ready" as const }, { sources: [] });
  if (access.limits.fullHolderLists || job.unlocked.has(access.subject)) return ok({ unlocked: true }, { sources: [] });
  if (!access.userId) return ok({ refused: "sign-in" as const }, { sources: [] });
  const holders = job.result.summary.holders;
  const credits = unlockCredits(holders);
  try {
    if (!(await takeScanCredits(access.userId, credits))) {
      return ok({ refused: "credits" as const, needed: credits, have: access.scanCredits }, { sources: [] });
    }
    try {
      await recordUsage(access.userId, {
        kind: "holder-snapshot",
        wallets: holders,
        chains: 1,
        freeUse: false,
        credits,
      });
    } catch (error) {
      await returnScanCredits(access.userId, credits).catch(() => {});
      throw error;
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  unlockSnapshot(job, access.subject);
  return ok({ unlocked: true, credits }, { sources: [] });
}
