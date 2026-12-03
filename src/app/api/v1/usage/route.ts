import type { NextRequest } from "next/server";
import { currentUser } from "@/server/auth/request";
import { fail, ok } from "@/server/http/response";
import { recentPayments } from "@/server/payments/service";
import { usageHistory } from "@/server/plans/usage";
import { accountLimiter, clientKey } from "@/server/rate-limit";

/** GET /api/v1/usage — the signed-in person's usage history and payments ("Plan and usage" page). */
export async function GET(request: NextRequest) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  let user;
  try {
    user = await currentUser(request);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  if (!user) return fail("UNAUTHORIZED");
  try {
    const [events, payments] = await Promise.all([
      usageHistory(user.userId),
      recentPayments(user.userId, { limit: 100 }),
    ]);
    return ok({ events, payments }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
