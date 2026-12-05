import type { NextRequest } from "next/server";
import { getAddress } from "viem";
import { fail, ok } from "@/server/http/response";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tokenFacts } from "@/server/token-creator/facts";
import { tcChain } from "@/server/token-creator/networks";
import { createdBy } from "@/server/token-creator/store";
import { viewOf } from "@/server/token-creator/view";

/**
 * GET /api/v1/token-creator/mine?creator=0x… — tokens a wallet created with CRYPY's factories, newest first (at most
 * 100), from the factories' TokenCreated events that CRYPY's server has read from the chain, with each token's current
 * name and symbol (one multicall per network). Public on-chain facts: anyone could read the same events, so no
 * sign-in is needed.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const creator = request.nextUrl.searchParams.get("creator") ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(creator)) return fail("INVALID_INPUT");
  try {
    // Only networks in use (test networks only when switched on).
    const rows = (await createdBy(creator)).filter((r) => tcChain(r.chain) !== null).map(viewOf);
    const byChain = new Map<string, typeof rows>();
    for (const row of rows) byChain.set(row.chain, [...(byChain.get(row.chain) ?? []), row]);
    const names = new Map<string, { name: string; symbol: string }>();
    await Promise.all(
      [...byChain].map(async ([chain, list]) => {
        // Names are a nicety: without them the list still shows every token by address.
        const facts = await tokenFacts(
          chain,
          list.map((r) => ({ token: r.token, kind: r.kind })),
        ).catch(() => null);
        for (const [key, f] of facts ?? []) names.set(`${chain}|${key}`, { name: f.name, symbol: f.symbol });
      }),
    );
    return ok(
      {
        tokens: rows.map((r) => ({
          ...r,
          token: getAddress(r.token),
          name: names.get(`${r.chain}|${r.token.toLowerCase()}`)?.name ?? "",
          symbol: names.get(`${r.chain}|${r.token.toLowerCase()}`)?.symbol ?? "",
        })),
      },
      { sources: [...byChain.keys()] },
    );
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
