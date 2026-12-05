import { type NextRequest } from "next/server";
import { getChain } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { cardImage } from "@/lib/share/card-image";
import { tokenCardText } from "@/lib/share/card-text";
import { fail } from "@/server/http/response";
import { clientKey, sharedCacheLimiter } from "@/server/rate-limit";
import { cachedTokenSecurity } from "@/server/services/lookups";

/**
 * GET /api/v1/token/{chain}/{address}/card — F-237: a PNG summary of the token's security check (the same cached
 * report the token page shows), with its date. Used as the page's preview image and for sharing.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain: chainKey, address } = await params;
  const chain = getChain(chainKey);
  if (!chain || !/^0x[0-9a-fA-F]{40}$/.test(address)) return fail("INVALID_INPUT");
  const limit = sharedCacheLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const report = await cachedTokenSecurity(chain.key, address).catch(() => null);
  if (!report) return fail("NOT_FOUND");
  const text = tokenCardText({
    symbol: sanitizeTokenText(report.facts.token.symbol, 16) || "Token",
    chainName: chain.name,
    address: address.toLowerCase(),
    level: report.level,
    counts: report.counts,
    checkedAt: new Date(report.facts.checkedAt).toISOString(),
  });
  return cardImage(text, 600);
}
