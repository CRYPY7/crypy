import { type NextRequest } from "next/server";
import { edgeCache, fail, ok } from "@/server/http/response";
import { clientKey, sharedCacheLimiter } from "@/server/rate-limit";
import { cachedGas } from "@/server/services/gas";
import { observe } from "@/server/outcomes/record";
import { classifyGas } from "@/lib/outcomes/classify";

/** GET /api/v1/gas — current fees on every supported chain (shared cache, ~10 s). Read-only. */
export async function GET(request: NextRequest) {
  const limit = sharedCacheLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    return ok(await observe("gas", () => cachedGas(), classifyGas), { sources: ["rpc"] }, { headers: edgeCache(10) });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
