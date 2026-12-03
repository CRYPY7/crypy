import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { batchFeeFor, checkPayment, reportTransaction, viewOf } from "@/server/payments/service";
import { recordUsage } from "@/server/plans/usage";
import { accountLimiter, clientKey } from "@/server/rate-limit";

const id = z.string().uuid();
const body = z.object({
  txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  revokes: z.number().int().min(2).max(20),
});

/**
 * POST /api/v1/batch-fee/{id} {txHash, revokes} — the batch that paid the fee was sent; it is checked on-chain (the
 * sender must be the quote's wallet and the treasury must have received the fee in that transaction's block).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/v1/batch-fee/[id]">) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const feeId = id.safeParse((await ctx.params).id);
  const parsed = body.safeParse(await readBodyJson(request, 1_000));
  if (!feeId.success || !parsed.success) return fail("INVALID_INPUT");
  try {
    const row = await batchFeeFor(feeId.data);
    if (!row) return fail("NOT_FOUND");
    const reported = await reportTransaction(row, parsed.data.txHash);
    if (reported !== "ok") return fail("CONFLICT");
    if (row.userId)
      await recordUsage(row.userId, {
        kind: "batch-revoke",
        wallets: parsed.data.revokes,
        chains: 1,
        freeUse: false,
        credits: 0,
      }).catch(() => {});
    const fresh = (await batchFeeFor(row.id)) ?? row;
    const next = await checkPayment(fresh).catch(() => fresh);
    return ok(viewOf(next), { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/** GET /api/v1/batch-fee/{id} — the fee's state (re-checked on-chain while it is being confirmed). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/batch-fee/[id]">) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const feeId = id.safeParse((await ctx.params).id);
  if (!feeId.success) return fail("INVALID_INPUT");
  try {
    const row = await batchFeeFor(feeId.data);
    if (!row) return fail("NOT_FOUND");
    const user = await currentUser(request).catch(() => null);
    if (row.userId && row.userId !== user?.userId) return fail("NOT_FOUND");
    const next = await checkPayment(row).catch(() => row);
    return ok(viewOf(next), { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
