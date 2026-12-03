import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser } from "@/server/auth/request";
import { fail, ok } from "@/server/http/response";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { resultFor } from "@/server/scan-lists/service";

const id = z.string().uuid();

/** GET /api/v1/scan-lists/{id}/results/{resultId} — one kept result: balances and what changed since the one before. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/scan-lists/[id]/results/[resultId]">) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = await ctx.params;
  const listId = id.safeParse(params.id);
  const resultId = id.safeParse(params.resultId);
  if (!listId.success || !resultId.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const result = await resultFor(user.userId, listId.data, resultId.data);
    if (!result) return fail("NOT_FOUND");
    return ok({ result }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
