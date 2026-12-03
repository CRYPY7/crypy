import type { NextRequest } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { createBatchFeeQuote } from "@/server/payments/service";
import { accountLimiter, clientKey } from "@/server/rate-limit";

const body = z.object({
  chain: z.string().max(20),
  payer: z.string().refine((a) => isAddress(a, { strict: false })),
});

/**
 * POST /api/v1/batch-fee {chain, payer} — the exact $1 fee for one batch revoke (X-27), in the network's coin, valid
 * 15 minutes. No account needed; the fee is paid inside the batch and checked on-chain when reported.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request).catch(() => null);
    const result = await createBatchFeeQuote({ userId: user?.userId ?? null, ...parsed.data });
    if (!result.ok)
      return fail(
        result.reason === "price"
          ? "UPSTREAM_UNAVAILABLE"
          : result.reason === "too-many"
            ? "CONFLICT"
            : "INVALID_INPUT",
      );
    return ok(result.payment, { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
