import type { NextRequest } from "next/server";
import { getChain } from "@/config/chains";
import { fail, ok } from "@/server/http/response";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { lockFormFacts } from "@/server/token-lock/state";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * GET /api/v1/token-lock/token?chain=bsc&token=0x…&wallet=0x… — what the lock form shows about a token, read from the
 * chain: name, symbol (sanitized), decimals, total supply, whether it is a liquidity-pool token, the wallet's balance
 * and the lock contract's fee. Public on-chain facts; no sign-in. Rate-limited per visitor.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = request.nextUrl.searchParams;
  const chain = getChain(params.get("chain") ?? "");
  const token = params.get("token") ?? "";
  const wallet = params.get("wallet");
  if (!chain || chain.family !== "evm" || !ADDRESS.test(token) || (wallet !== null && !ADDRESS.test(wallet)))
    return fail("INVALID_INPUT");
  try {
    const facts = await lockFormFacts(chain.key, token, wallet);
    if (!facts) return fail("NOT_FOUND");
    return ok(facts, { sources: [chain.key] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
