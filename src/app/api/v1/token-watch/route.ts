import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { TOKEN_WATCH_MAX, change } from "@/lib/token-watch/list";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { requestAccess } from "@/server/plans/access";
import { fail, ok } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedTokenLookup, cachedTokenQuotes, savedTokenLevel } from "@/server/services/lookups";

const body = z.object({
  tokens: z
    .array(z.object({ chain: z.string().max(32), address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) }))
    .max(TOKEN_WATCH_MAX),
});

/**
 * POST /api/v1/token-watch {tokens: [{chain, address}]} — F-221, for the token watchlist kept in the browser: each
 * token's symbol, price now and 24-hour change (on-chain DEX pools) and the headline of CRYPY's last full security
 * check (at most 6 hours old; no new check is started). Nothing about the list is stored.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 12_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  // The plan's limit (owner decision 2026-12-05): the list lives in the browser, so the server reads only that many.
  const allowed = (await requestAccess(request)).limits.tokenWatchItems;
  const tokens = parsed.data.tokens
    .slice(0, allowed)
    .map((t) => ({ chain: t.chain, address: t.address.toLowerCase() }))
    .filter((t) => getChain(t.chain)?.family === "evm");
  const byChain = new Map<string, string[]>();
  for (const t of tokens) byChain.set(t.chain, [...(byChain.get(t.chain) ?? []), t.address]);
  const quotes = new Map<string, { usd: number | null; usd24h: number | null }>();
  await Promise.all(
    [...byChain].map(async ([chain, addresses]) => {
      const answer = await cachedTokenQuotes(chain, [...new Set(addresses)].sort().join(",")).catch(() => null);
      for (const [a, q] of Object.entries(answer ?? {})) quotes.set(`${chain}:${a}`, q);
    }),
  );
  const rows = await Promise.all(
    tokens.map(async (t) => {
      const [lookup, level] = await Promise.all([
        cachedTokenLookup(t.chain, t.address).catch(() => null),
        savedTokenLevel(t.chain, t.address),
      ]);
      const q = quotes.get(`${t.chain}:${t.address}`) ?? null;
      return {
        chain: t.chain,
        address: t.address,
        symbol: lookup?.token ? sanitizeTokenText(lookup.token.symbol, 16) || null : null,
        name: lookup?.token ? sanitizeTokenText(lookup.token.name, 40) || null : null,
        priceUsd: q?.usd ?? null,
        change24h: change(q?.usd ?? null, q?.usd24h ?? null),
        level: level?.level ?? null,
        levelAt: level?.at ?? null,
      };
    }),
  );
  return ok({ tokens: rows }, { sources: ["rpc", "dex-pools"] });
}
