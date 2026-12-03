import type { NextRequest } from "next/server";
import { limitsJson } from "@/lib/plans/plans";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { clientKey, sessionLimiter } from "@/server/rate-limit";

/** GET /api/v1/plan — this browser's plan level, its limits, Pro end date and prepaid scan credits. */
export async function GET(request: NextRequest) {
  const limit = sessionLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const access = await requestAccess(request);
  return ok(
    {
      tier: access.tier,
      signedIn: access.userId !== null,
      address: access.address,
      planUntil: access.planUntil?.toISOString() ?? null,
      scanCredits: access.scanCredits,
      limits: limitsJson(access.tier),
    },
    { sources: [] },
  );
}
