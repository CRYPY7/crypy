import { type NextRequest } from "next/server";
import { getChain } from "@/config/chains";
import { isTimeframe } from "@/lib/market/trades";
import { classifyMarket } from "@/lib/outcomes/classify";
import { edgeCache, fail, ok } from "@/server/http/response";
import { MarketUnavailable, tokenMarket } from "@/server/market/service";
import { observe } from "@/server/outcomes/record";
import { clientKey, sharedCacheLimiter } from "@/server/rate-limit";

/**
 * GET /api/v1/token/{chain}/{address}/market?pool=&tf= — the token's pools, and for the chosen (else the deepest)
 * pool its recent trades and candles. Read-only; histories are shared between visitors and topped up every 15 s.
 * Refusals: 503 with `unavailable` ("no-provider" or "budget") when no history can be read here.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ chain: string; address: string }> }) {
  const limit = sharedCacheLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { chain, address } = await params;
  const pool = request.nextUrl.searchParams.get("pool") ?? undefined;
  const tf = request.nextUrl.searchParams.get("tf") ?? "15m";
  if (
    !getChain(chain) ||
    !/^0x[0-9a-fA-F]{40}$/.test(address) ||
    (pool !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(pool)) ||
    !isTimeframe(tf)
  ) {
    return fail("INVALID_INPUT");
  }
  try {
    const answer = await observe(
      "token-market",
      () => tokenMarket(chain, address, { pool, timeframe: tf }),
      (r) => (r ? classifyMarket(r) : { outcome: "full", reasons: [] }),
    );
    if (!answer) return fail("NOT_FOUND");
    return ok(answer, { sources: ["rpc", "alchemy-transfers"] }, { headers: edgeCache(15) });
  } catch (error) {
    if (error instanceof MarketUnavailable && error.reason !== "error") {
      return ok({ unavailable: error.reason }, { sources: [] });
    }
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
