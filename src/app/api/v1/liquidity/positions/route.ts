import type { NextRequest } from "next/server";
import { liquidityDexes } from "@/lib/token-creator/onchain";
import { fail, ok } from "@/server/http/response";
import { liquidityPositions } from "@/server/liquidity/positions";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tcChain } from "@/server/token-creator/networks";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * GET /api/v1/liquidity/positions?chain=bsc&owner=0x…[&q=0x…] — "My pools": v2 liquidity positions of an address for
 * the tokens it created with CRYPY, plus one looked-up token or pool address (server/liquidity/positions.ts). Public
 * on-chain facts; no sign-in; any address can be viewed (read-only).
 *
 * API cost: 3 to 5 RPC requests (multicalls) per call, no paid source: Free, rate-limited like the Token Creator.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = request.nextUrl.searchParams;
  const chain = tcChain(params.get("chain") ?? "");
  const owner = params.get("owner") ?? "";
  const q = params.get("q") ?? "";
  if (!chain || liquidityDexes(chain.key).length === 0 || !ADDRESS.test(owner) || (q !== "" && !ADDRESS.test(q)))
    return fail("INVALID_INPUT");
  try {
    const result = await liquidityPositions(chain, owner, q || null);
    return ok(result, { sources: [chain.key] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
