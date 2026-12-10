import type { NextRequest } from "next/server";
import { z } from "zod";
import { adminAccessFromRequest } from "@/server/admin/auth";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { accountLimiter, clientKey } from "@/server/rate-limit";
import { SWITCHES, setSwitch } from "@/server/switches";

const body = z.object({ name: z.enum(SWITCHES), on: z.boolean() });

/** POST /api/v1/admin/switches {name, on} — an admin pauses or opens a tool. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const access = await adminAccessFromRequest(request);
    if (access.kind === "signed-out") return fail("UNAUTHORIZED");
    if (access.kind !== "admin") return fail("FORBIDDEN");
    const parsed = body.safeParse(await readBodyJson(request, 1_000));
    if (!parsed.success) return fail("INVALID_INPUT");
    await setSwitch(parsed.data.name, parsed.data.on);
    return ok(parsed.data, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
