import { type NextRequest } from "next/server";
import { z } from "zod";
import { classifyDone } from "@/lib/outcomes/classify";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { lookupPools } from "@/server/pool-lookup/service";
import { clientKey, searchLimiter } from "@/server/rate-limit";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const query = z.object({
  chain: z.string().max(32),
  a: z.string().regex(ADDRESS),
  b: z.union([z.literal(""), z.string().regex(ADDRESS)]),
});

/**
 * GET /api/v1/pool-lookup?chain=&a=&b= → token A's v2 pools with token B (default: the network's wrapped coin) on the
 * network's v2 exchanges, with reserves. `error`: "not-token", "same-token" or "unsupported" (still a 200: an answer).
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const p = request.nextUrl.searchParams;
  const parsed = query.safeParse({ chain: p.get("chain") ?? "", a: p.get("a") ?? "", b: p.get("b") ?? "" });
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const result = await observe(
      "pool-lookup",
      () => lookupPools(parsed.data.chain, parsed.data.a, parsed.data.b || null),
      classifyDone,
    );
    return ok(result.ok ? { lookup: result.value, error: null } : { lookup: null, error: result.error }, {
      sources: ["rpc"],
    });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
