import type { NextRequest } from "next/server";
import { z } from "zod";
import { listUpdate } from "@/lib/scan-lists/rules";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { deleteList, listFor, resultsFor, updateList } from "@/server/scan-lists/service";

const id = z.string().uuid();

/** GET /api/v1/scan-lists/{id} — one saved list with its addresses and the results kept for it. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/scan-lists/[id]">) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const listId = id.safeParse((await ctx.params).id);
  if (!listId.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const list = await listFor(user.userId, listId.data);
    if (!list) return fail("NOT_FOUND");
    return ok({ list, results: (await resultsFor(user.userId, listId.data)) ?? [] }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/** PATCH /api/v1/scan-lists/{id} {name?, schedule?, alerts?} — `{refused: "schedule"}` for daily above 2,000. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/v1/scan-lists/[id]">) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const listId = id.safeParse((await ctx.params).id);
  const parsed = listUpdate.safeParse(await readBodyJson(request, 2_000));
  if (!listId.success || !parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    const result = await updateList(user.userId, listId.data, parsed.data);
    if (!result.ok)
      return result.reason === "not-found" ? fail("NOT_FOUND") : ok({ refused: result.reason }, { sources: [] });
    return ok({ list: result.list }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

/** DELETE /api/v1/scan-lists/{id} — the list and its results. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/v1/scan-lists/[id]">) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const listId = id.safeParse((await ctx.params).id);
  if (!listId.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    if (!(await deleteList(user.userId, listId.data))) return fail("NOT_FOUND");
    return ok({ deleted: true }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
