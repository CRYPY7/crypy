import type { NextRequest } from "next/server";
import { limitsJson, nextUtcMidnight } from "@/lib/plans/plans";
import { fail, ok } from "@/server/http/response";
import { requestAccess, usedToday } from "@/server/plans/access";
import { clientKey, sessionLimiter } from "@/server/rate-limit";

/**
 * GET /api/v1/plan — this browser's plan level, its limits, Pro end date, prepaid scan credits and today's use of the
 * daily limits (so pages can show what's left before anything is started).
 */
export async function GET(request: NextRequest) {
  const limit = sessionLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const access = await requestAccess(request);
  const scansToday = await usedToday(access.subject, "server-scan").catch(() => null);
  return ok(
    {
      tier: access.tier,
      signedIn: access.userId !== null,
      address: access.address,
      planUntil: access.planUntil?.toISOString() ?? null,
      scanCredits: access.scanCredits,
      limits: limitsJson(access.tier),
      today: { serverScans: scansToday, resetsAt: nextUtcMidnight().toISOString() },
    },
    { sources: [] },
  );
}
