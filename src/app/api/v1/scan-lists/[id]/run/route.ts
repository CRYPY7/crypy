import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { fail, ok } from "@/server/http/response";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { requestRun } from "@/server/scan-lists/service";

const id = z.string().uuid();

/**
 * POST /api/v1/scan-lists/{id}/run — "Scan now": the list is scanned by the background worker within a few minutes.
 * Refusals: `not-pro`, `running`, `too-soon` (once every 10 minutes).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/v1/scan-lists/[id]/run">) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const listId = id.safeParse((await ctx.params).id);
  if (!listId.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const result = await requestRun(user.userId, listId.data);
    if (!result.ok)
      return result.reason === "not-found" ? fail("NOT_FOUND") : ok({ refused: result.reason }, { sources: [] });
    return ok({ queued: true }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
