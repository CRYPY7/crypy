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
      () =>
        tokenMarket(chain, address, { pool, timeframe: tf }).catch((error: unknown) => {
          // No history here (no provider, or today's share is used up): the page says so; not a failure.
          if (error instanceof MarketUnavailable && error.reason !== "error") return error;
          throw error;
        }),
      (r) =>
        r instanceof MarketUnavailable
          ? { outcome: "partial", reasons: [`history not read: ${r.reason}`] }
          : r
            ? classifyMarket(r)
            : { outcome: "full", reasons: [] },
    );
    if (answer instanceof MarketUnavailable) return ok({ unavailable: answer.reason }, { sources: [] });
    if (!answer) return fail("NOT_FOUND");
    return ok(answer, { sources: ["rpc", "alchemy-transfers"] }, { headers: edgeCache(15) });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
