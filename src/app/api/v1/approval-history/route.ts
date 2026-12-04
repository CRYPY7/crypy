import { type NextRequest } from "next/server";
import { z } from "zod";
import { nextUtcMidnight } from "@/lib/plans/plans";
import {
  HistoryBusy,
  activeHistoryOf,
  existingHistory,
  historyChains,
  joinHistory,
  startHistory,
} from "@/server/approval-history/service";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess, returnUse, takeUse } from "@/server/plans/access";
import { clientKey, scanStartLimiter } from "@/server/rate-limit";

const body = z.object({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  chains: z.array(z.string().max(32)).max(16).optional(),
});

/**
 * POST /api/v1/approval-history {address, chains?} — starts reading a wallet's approval history on the networks
 * asked (the page sends the networks it scanned; without `chains`, every network where it can be read) and answers
 * {id}. Refusals are answers: "unavailable" (no
 * network here can read it), "active" (one at a time, with its id), "daily" (plan limit `approvalHistoriesPerDay`),
 * "busy". The same wallet and networks read in the last 10 minutes are shared without using a daily read.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = scanStartLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 2_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const possible = historyChains();
  const chains = parsed.data.chains ? possible.filter((c) => parsed.data.chains!.includes(c.key)) : possible;
  if (chains.length === 0) return ok({ refused: "unavailable" as const }, { sources: [] });
  const resetsAt = nextUtcMidnight().toISOString();
  const access = await requestAccess(request);
  const active = activeHistoryOf(access.subject);
  if (active) return ok({ refused: "active" as const, id: active }, { sources: [] });
  const shared = existingHistory(
    parsed.data.address,
    chains.map((c) => c.key),
  );
  if (shared) {
    joinHistory(shared, access.subject);
    return ok({ id: shared, shared: true }, { sources: [] });
  }
  try {
    if (!(await takeUse(access.subject, "approval-history", access.limits.approvalHistoriesPerDay))) {
      return ok(
        { refused: "daily" as const, perDay: access.limits.approvalHistoriesPerDay, resetsAt },
        { sources: [] },
      );
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  try {
    return ok({ id: startHistory(access.subject, parsed.data.address, chains, true), shared: false }, { sources: [] });
  } catch (error) {
    await returnUse(access.subject, "approval-history").catch(() => {});
    if (error instanceof HistoryBusy) return ok({ refused: "busy" as const }, { sources: [] });
    throw error;
  }
}
