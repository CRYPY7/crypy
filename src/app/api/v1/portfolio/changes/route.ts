import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { PORTFOLIO_CHANGE_TOKENS } from "@/lib/portfolio/day-change";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedTokenQuotes } from "@/server/services/lookups";

const body = z.object({
  chain: z.string().max(32),
  tokens: z.array(z.string().regex(/^0x[0-9a-fA-F]{40}$/)).max(PORTFOLIO_CHANGE_TOKENS),
});

/**
 * POST /api/v1/portfolio/changes {chain, tokens} — the Portfolio's 24-hour column: prices now and about 24 hours ago
 * for the network's own coin ("native") and up to 15 of the visitor's largest tokens, from on-chain DEX pools (two
 * readings, cached 5 minutes; no paid API). Free: the list is short and the answer is shared by everyone asking for
 * the same tokens. Nothing about the wallet is sent or stored.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 4_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const chain = getChain(parsed.data.chain);
  if (!chain || chain.family !== "evm") return fail("INVALID_INPUT");
  const tokens = [...new Set(parsed.data.tokens.map((t) => t.toLowerCase()))].sort().join(",");
  const quotes = await cachedTokenQuotes(chain.key, tokens).catch(() => null);
  if (!quotes) return fail("UPSTREAM_UNAVAILABLE");
  return ok({ quotes }, { sources: ["rpc", "dex-pools"] });
}
