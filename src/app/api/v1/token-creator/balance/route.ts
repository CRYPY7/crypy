import type { NextRequest } from "next/server";
import { fail, ok } from "@/server/http/response";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tcChain, tcClient } from "@/server/token-creator/networks";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * GET /api/v1/token-creator/balance?chain=bsc-testnet&wallet=0x… — the wallet's test-coin balance on a Token Creator
 * test network, for the "do you have enough test coins?" helper. Test networks only (and only while they are switched
 * on): one eth_getBalance through the network's free public nodes, outside the site's paid provider budgets. Main
 * networks answer NOT_FOUND; there the wallet itself shows the balance before anything is signed.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = request.nextUrl.searchParams;
  const chain = tcChain(params.get("chain") ?? "");
  const wallet = params.get("wallet") ?? "";
  if (!ADDRESS.test(wallet)) return fail("INVALID_INPUT");
  if (!chain?.testnet) return fail("NOT_FOUND");
  try {
    const balance = await tcClient(chain).getBalance({ address: wallet as `0x${string}` });
    return ok(
      { balance: balance.toString(), symbol: chain.nativeSymbol, decimals: chain.nativeDecimals },
      { sources: [chain.key] },
    );
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
