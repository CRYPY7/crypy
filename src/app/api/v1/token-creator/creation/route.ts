import type { NextRequest } from "next/server";
import { fail, ok } from "@/server/http/response";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tcChain } from "@/server/token-creator/networks";
import { creationFromTx } from "@/server/token-creator/reader";
import { findCreatedByTx } from "@/server/token-creator/store";
import { viewOf } from "@/server/token-creator/view";

/**
 * GET /api/v1/token-creator/creation?chain=bsc&tx=0x… — the token a Token Creator transaction created, read from the
 * chain (the factory's TokenCreated event in its receipt), with its source verification status. The result page asks
 * every few seconds while the transaction is pending or the token is being verified.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const chain = tcChain(request.nextUrl.searchParams.get("chain") ?? "");
  const tx = request.nextUrl.searchParams.get("tx") ?? "";
  if (!chain || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return fail("INVALID_INPUT");
  try {
    const saved = await findCreatedByTx(chain.key, tx);
    if (saved) return ok({ status: "created", token: viewOf(saved) }, { sources: [chain.key] });
    const found = await creationFromTx(chain.key, tx);
    return ok(
      found.status === "created" ? { status: "created", token: viewOf(found.token) } : { status: found.status },
      { sources: [chain.key] },
    );
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
