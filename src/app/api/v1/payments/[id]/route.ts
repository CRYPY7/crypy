import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { checkPayment, paymentFor, reportTransaction, viewOf } from "@/server/payments/service";
import { accountLimiter, clientKey } from "@/server/rate-limit";

const id = z.string().uuid();
const body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

/** GET /api/v1/payments/{id} — the payment's state (a reported one is checked on-chain again). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/payments/[id]">) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const paymentId = id.safeParse((await ctx.params).id);
  if (!paymentId.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const row = await paymentFor(user.userId, paymentId.data);
    if (!row) return fail("NOT_FOUND");
    const next = await checkPayment(row).catch(() => row);
    return ok(viewOf(next), { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/** POST /api/v1/payments/{id} {txHash} — the payer reports the transaction; it is checked on-chain at once. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/v1/payments/[id]">) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const paymentId = id.safeParse((await ctx.params).id);
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  if (!paymentId.success || !parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const row = await paymentFor(user.userId, paymentId.data);
    if (!row) return fail("NOT_FOUND");
    const reported = await reportTransaction(row, parsed.data.txHash);
    if (reported !== "ok") return fail("CONFLICT");
    const fresh = (await paymentFor(user.userId, row.id)) ?? row;
    const next = await checkPayment(fresh).catch(() => fresh);
    return ok(viewOf(next), { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
