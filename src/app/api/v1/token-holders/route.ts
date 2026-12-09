import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { nextUtcMidnight } from "@/lib/plans/plans";
import { sameOrigin } from "@/server/auth/request";
import { getEvmClient } from "@/server/chains/evm/providers";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess, returnUse, takeUse } from "@/server/plans/access";
import { clientKey, scanStartLimiter, searchLimiter } from "@/server/rate-limit";
import { goPlusTopHolders } from "@/server/services/top-holders";

const body = z.object({
  chain: z.string().max(32),
  token: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  block: z
    .string()
    .regex(/^\d{1,12}$/)
    .optional(),
});

/**
 * POST /api/v1/token-holders {chain, token} — the largest holders of a token too big for a Holder Snapshot (task 8):
 * GoPlus's list, every balance read from the chain now. Free (cached GoPlus answer + one multicall); never uses a
 * daily snapshot.
 *
 * With `block` (task 8b): the same list of today's largest holders, their balances read at that past block from an
 * archive node. That costs archive reads, so it is Pro only and uses one of the day's Holder Snapshots, given back if
 * it can't be read. Refusals: "pro", "daily" (with perDay and resetsAt), "future".
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  const limiter = parsed.success && parsed.data.block ? scanStartLimiter : searchLimiter;
  const limit = limiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  if (!parsed.success) return fail("INVALID_INPUT");
  const chain = getChain(parsed.data.chain);
  if (!chain || chain.family !== "evm" || chain.status !== "live") return fail("INVALID_INPUT");
  const token = parsed.data.token;
  if (!parsed.data.block) {
    try {
      return ok(await goPlusTopHolders(chain, token), { sources: ["goplus", "rpc"] });
    } catch {
      return fail("UPSTREAM_UNAVAILABLE");
    }
  }

  const block = BigInt(parsed.data.block);
  const access = await requestAccess(request);
  if (access.tier !== "pro") return ok({ refused: "pro" as const }, { sources: [] });
  try {
    const head = await getEvmClient(chain).getBlockNumber();
    if (block < 1n || block > head) return ok({ refused: "future" as const }, { sources: [] });
    if (!(await takeUse(access.subject, "holder-snapshot", access.limits.snapshotsPerDay))) {
      return ok(
        {
          refused: "daily" as const,
          perDay: access.limits.snapshotsPerDay,
          resetsAt: nextUtcMidnight().toISOString(),
        },
        { sources: [] },
      );
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  try {
    const answer = await goPlusTopHolders(chain, token, block);
    if (answer.status !== "ok") await returnUse(access.subject, "holder-snapshot").catch(() => {});
    return ok(answer, { sources: ["goplus", "rpc-archive"] });
  } catch {
    await returnUse(access.subject, "holder-snapshot").catch(() => {});
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
