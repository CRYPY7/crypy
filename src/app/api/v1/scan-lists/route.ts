import type { NextRequest } from "next/server";
import { newListInput } from "@/lib/scan-lists/rules";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { createList, listsFor } from "@/server/scan-lists/service";

/** GET /api/v1/scan-lists — the signed-in person's saved lists (Bulk scan Pro, X-28), without their addresses. */
export async function GET(request: NextRequest) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    return ok({ lists: await listsFor(user.userId) }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/**
 * POST /api/v1/scan-lists {name, addresses, chains, tokens, schedule, alerts} — save a list (Pro). Refusals are
 * answers: `{refused: "not-pro" | "too-many" | "schedule" | "chain"}`. Up to 10,000 addresses (about 450 KB).
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = newListInput.safeParse(await readBodyJson(request, 600_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const result = await createList(user.userId, parsed.data);
    if (!result.ok) return ok({ refused: result.reason }, { sources: [] });
    return ok({ list: result.list }, { sources: [] }, { status: 201 });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
