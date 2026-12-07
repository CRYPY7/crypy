import type { NextRequest } from "next/server";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyText } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { addSubscription, browserCount, parseSubscription, pushKeys, removeSubscription } from "@/server/push/store";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { rememberLocale } from "@/server/alerts/locale";

async function readJson(request: NextRequest): Promise<unknown> {
  const raw = await readBodyText(request, 4_000);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * POST /api/v1/alerts/push — "Turn on in this browser" (F-225): saves the browser's push subscription (its push service
 * address and encryption keys) for the signed-in account. Only known push services are accepted.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  if (!pushKeys()) return fail("UPSTREAM_UNAVAILABLE");
  const target = parseSubscription(await readJson(request));
  if (!target) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    if ((await addSubscription(user.userId, target)) === "full") return fail("CONFLICT");
    await rememberLocale(user.userId, request);
    return ok({ browsers: await browserCount(user.userId) }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/** DELETE /api/v1/alerts/push — "Turn off in this browser": forgets this browser's subscription. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const body = (await readJson(request)) as { endpoint?: unknown } | undefined;
  if (typeof body?.endpoint !== "string" || body.endpoint.length > 1_000) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    await removeSubscription(user.userId, body.endpoint);
    return ok({ browsers: await browserCount(user.userId) }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
