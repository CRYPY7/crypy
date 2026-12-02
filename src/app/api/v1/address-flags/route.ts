import { type NextRequest } from "next/server";
import { classifyLists } from "@/lib/outcomes/classify";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { addressFlags } from "@/server/security/lists";

const MAX = 20;

/**
 * GET /api/v1/address-flags?addresses=0x…,0x… (at most 20) → which of them public lists name as drainer or scam
 * addresses. Used by the Signature Safety Checker when the visitor asks for it. Nothing is stored.
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const list = (request.nextUrl.searchParams.get("addresses") ?? "").split(",").filter(Boolean);
  if (list.length === 0 || list.length > MAX || !list.every((a) => /^0x[0-9a-fA-F]{40}$/.test(a)))
    return fail("INVALID_INPUT");
  try {
    const result = await observe(
      "address-flags",
      () => addressFlags(list),
      (r) => classifyLists({ missing: r.listAt ? [] : ["scamsniffer"] }),
    );
    return ok(result, { sources: ["scamsniffer-scam-database", "crypy"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
