import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { createQuote, recentPayments } from "@/server/payments/service";
import { accountLimiter, clientKey } from "@/server/rate-limit";

const body = z.object({ product: z.string().max(32), chain: z.string().max(32), coin: z.string().max(16) });

/**
 * POST /api/v1/payments {product, chain, coin} — a quote: the exact amount, valid 15 minutes, to be paid from the
 * signed-in wallet to CRYPY's treasury. GET — this account's recent payments.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 2_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const result = await createQuote({ userId: user.userId, payer: user.address, ...parsed.data });
    if (!result.ok)
      return result.reason === "price"
        ? fail("UPSTREAM_UNAVAILABLE")
        : fail(result.reason === "too-many" ? "CONFLICT" : "INVALID_INPUT");
    return ok(result.payment, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

export async function GET(request: NextRequest) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    return ok({ payments: await recentPayments(user.userId) }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
