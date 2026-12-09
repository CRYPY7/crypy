import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { goPlusTopHolders } from "@/server/services/top-holders";

const body = z.object({ chain: z.string().max(32), token: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

/**
 * POST /api/v1/token-holders {chain, token} — the token page's top holders for tokens too big for a Holder Snapshot
 * (task 8): GoPlus's list, every balance read from the chain now. Free (cached GoPlus answer + one multicall); never
 * uses a daily snapshot.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const chain = getChain(parsed.data.chain);
  if (!chain || chain.family !== "evm" || chain.status !== "live") return fail("INVALID_INPUT");
  try {
    return ok(await goPlusTopHolders(chain, parsed.data.token), { sources: ["goplus", "rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
