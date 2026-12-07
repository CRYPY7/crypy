import type { NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { formatUnits } from "viem";
import { cardImage } from "@/lib/share/card-image";
import { lockCardText } from "@/lib/share/card-text";
import { sharePercent } from "@/modules/tools/token-lock/format";
import { fail } from "@/server/http/response";
import { clientKey, sharedCacheLimiter } from "@/server/rate-limit";
import { tcChain, tcChainName } from "@/server/token-creator/networks";
import { lockState } from "@/server/token-lock/state";

/**
 * GET /api/v1/token-lock/card?chain=bsc&id=12 — the share card (PNG) of a lock: what is still locked, its share of the
 * token's supply and the unlock date, as CRYPY's lock contract reports them (getLock), with the reading's date. Used
 * as the lock page's preview image on X and Telegram.
 *
 * API cost: the lock page's own reading (one multicall plus the token's details, kept 15 seconds), cached 5 minutes by
 * the client and CDN; no paid source. Free, rate-limited like the other share cards.
 */
export async function GET(request: NextRequest) {
  const limit = sharedCacheLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const chain = tcChain(request.nextUrl.searchParams.get("chain") ?? "");
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!chain || !/^\d{1,30}$/.test(id)) return fail("INVALID_INPUT");
  try {
    const lock = await lockState(chain.key, id);
    if (!lock) return fail("NOT_FOUND");
    const { meta } = lock;
    const remaining = BigInt(lock.amount) - BigInt(lock.withdrawn);
    const text = lockCardText({
      id: lock.id,
      // Symbols are sanitized by tokenMeta (third-party text).
      title: meta.lp ? `${meta.lp.symbol0}/${meta.lp.symbol1} LP` : meta.symbol || "Token",
      // The card is English until reviewed non-Latin fonts ship, like the other preview images.
      chainName: tcChainName((await getTranslations({ locale: "en" })) as (key: string) => string, chain.key),
      testnet: chain.testnet,
      status: lock.status,
      remaining: Number(formatUnits(remaining > 0n ? remaining : 0n, meta.decimals)),
      share: sharePercent(remaining > 0n ? remaining : 0n, BigInt(meta.totalSupply), "en"),
      endTime: lock.endTime,
      gradual: lock.startTime !== lock.endTime,
      checkedAt: new Date().toISOString(),
    });
    return cardImage(text, 300);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
