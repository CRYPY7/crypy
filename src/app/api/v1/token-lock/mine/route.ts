import type { NextRequest } from "next/server";
import { configuredLocks } from "@/config/token-creator";
import { fail, ok } from "@/server/http/response";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tcChain } from "@/server/token-creator/networks";
import { LOCK_LIST_LIMIT, locksOfOwner } from "@/server/token-lock/state";

/**
 * GET /api/v1/token-lock/mine?owner=0x… — locks whose withdrawal wallet is `owner`, on every network with a CRYPY lock
 * contract, read from the contract itself (newest first, at most 50 per network). Public on-chain facts: no sign-in.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const owner = request.nextUrl.searchParams.get("owner") ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) return fail("INVALID_INPUT");
  const chains = configuredLocks()
    .map((l) => l.chain)
    .filter((chain) => tcChain(chain) !== null);
  const results = await Promise.all(
    chains.map(async (chain) => {
      try {
        return { chain, list: await locksOfOwner(chain, owner) };
      } catch {
        return { chain, list: null, failed: true };
      }
    }),
  );
  return ok(
    {
      locks: results.flatMap((r) => r.list?.locks ?? []),
      more: results.some((r) => (r.list?.total ?? 0) > LOCK_LIST_LIMIT),
      unavailable: results.filter((r) => "failed" in r).map((r) => r.chain),
    },
    { sources: chains },
  );
}
