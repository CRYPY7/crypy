import type { NextRequest } from "next/server";
import { pushTest } from "@/lib/alerts/format";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { getDb } from "@/server/db/client";
import { fail, ok } from "@/server/http/response";
import { defaultPushSend, pushToUser } from "@/server/push/deliver";
import { authLimiter, clientKey } from "@/server/rate-limit";
import { rememberLocale } from "@/server/alerts/locale";
import { textsFor } from "@/server/alerts/texts";

/** POST /api/v1/alerts/push/test — "Send test": one test notification to each browser turned on for the account. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = authLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const send = defaultPushSend();
  if (!send) return fail("UPSTREAM_UNAVAILABLE");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const texts = await textsFor(await rememberLocale(user.userId, request));
    const result = await pushToUser(
      user.userId,
      [{ message: pushTest(texts), urgency: "normal" }],
      await getDb(),
      new Date(),
      send,
    );
    if (result === "none") return fail("NOT_FOUND");
    if (result === "failed") return fail("UPSTREAM_UNAVAILABLE");
    return ok({ sent: true }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
