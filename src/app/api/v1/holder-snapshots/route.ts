import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { nextUtcMidnight } from "@/lib/plans/plans";
import { sameOrigin } from "@/server/auth/request";
import { evmBlockAtTime } from "@/server/chains/evm/block-time";
import { getEvmClient } from "@/server/chains/evm/providers";
import {
  SnapshotBusy,
  activeJobOf,
  existingSnapshot,
  joinSnapshot,
  knownTooBig,
  snapshotAvailability,
  startSnapshot,
} from "@/server/holder-snapshot/service";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess, returnUse, takeUse } from "@/server/plans/access";
import { clientKey, scanStartLimiter } from "@/server/rate-limit";

const body = z.object({
  chain: z.string().max(32),
  token: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  at: z
    .union([
      z.object({ time: z.number().int().min(1_438_000_000).max(4_102_444_800) }),
      z.object({ block: z.string().regex(/^\d{1,12}$/) }),
    ])
    .optional(),
});
/** Blocks behind the newest that a "now" snapshot uses, so a short reorganisation can't change it. */
const CONFIRMATIONS = 3n;
const RESOLVE_MS = 20_000;

/**
 * POST /api/v1/holder-snapshots {chain, token, at?: {time} | {block}} — starts a holder snapshot (or joins the same
 * one someone already ran) and answers {id}. Refusals are answers: "active" (one at a time, with its id), "daily"
 * (plan limit `snapshotsPerDay`), "too-many" (this token already stopped at the transfer limit; nothing counted),
 * "budget" (Alchemy's daily allowance is used up), "unavailable" (no transfer
 * history on this network), "future" (that date or block hasn't happened), "busy" (the line is full).
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = scanStartLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 2_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const chain = getChain(parsed.data.chain);
  if (!chain || chain.family !== "evm" || chain.status !== "live") return fail("INVALID_INPUT");
  const token = parsed.data.token;
  const resetsAt = nextUtcMidnight().toISOString();

  const availability = snapshotAvailability(chain);
  if (availability !== "ok") return ok({ refused: availability, resetsAt }, { sources: [] });

  // Task 8: a token that already stopped at the transfer limit can't finish now either; nothing is counted.
  if (!parsed.data.at && (await knownTooBig(chain.key, token))) {
    return ok({ refused: "too-many" as const }, { sources: [] });
  }

  const access = await requestAccess(request);
  const active = activeJobOf(access.subject);
  if (active) return ok({ refused: "active" as const, id: active }, { sources: [] });

  let block: bigint;
  try {
    const head = await getEvmClient(chain).getBlockNumber();
    const at = parsed.data.at;
    if (!at) block = head - CONFIRMATIONS;
    else if ("block" in at) block = BigInt(at.block);
    else {
      const found = await Promise.race([
        evmBlockAtTime(chain, at.time),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), RESOLVE_MS)),
      ]);
      if (!found) return fail("UPSTREAM_UNAVAILABLE");
      if (found.estimate) return ok({ refused: "future" as const }, { sources: [] });
      // The last block at or before the chosen time.
      block = BigInt(found.time > at.time ? Math.max(1, found.block - 1) : found.block);
    }
    if (block > head - CONFIRMATIONS || block < 1n) return ok({ refused: "future" as const }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }

  // The same snapshot already exists: share it (no daily snapshot used).
  const shared = existingSnapshot(chain.key, token, parsed.data.at ? { block } : { now: true });
  if (shared) {
    joinSnapshot(shared, access.subject);
    return ok({ id: shared, shared: true }, { sources: [] });
  }

  try {
    if (!(await takeUse(access.subject, "holder-snapshot", access.limits.snapshotsPerDay))) {
      return ok({ refused: "daily" as const, perDay: access.limits.snapshotsPerDay, resetsAt }, { sources: [] });
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  try {
    const id = startSnapshot(access.subject, chain, token, block, { now: !parsed.data.at, charged: true });
    return ok({ id, shared: false }, { sources: [] });
  } catch (error) {
    await returnUse(access.subject, "holder-snapshot").catch(() => {});
    if (error instanceof SnapshotBusy) return ok({ refused: "busy" as const }, { sources: [] });
    throw error;
  }
}
