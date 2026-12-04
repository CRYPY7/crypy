import { type NextRequest } from "next/server";
import { z } from "zod";
import { classifyDone } from "@/lib/outcomes/classify";
import { ENS_CHUNK } from "@/modules/tools/batch-balance/extras";
import { sameOrigin } from "@/server/auth/request";
import { EnsUnavailable, ensNames } from "@/server/batch-scan/ens";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { bulkLookupLimiter, clientKey } from "@/server/rate-limit";

const body = z.object({
  addresses: z
    .array(z.string().regex(/^0x[0-9a-fA-F]{40}$/))
    .min(1)
    .max(ENS_CHUNK),
});

/**
 * POST /api/v1/batch-ens {addresses} → {names: {address: name | null}}: primary ENS names (forward-verified) for the
 * Batch Balance Scanner, up to 200 per request. Read on Ethereum; nothing is stored or logged.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = bulkLookupLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 16_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const names = await observe("batch-ens", () => ensNames(parsed.data.addresses), classifyDone);
    return ok({ names }, { sources: ["ens"] });
  } catch (error) {
    return fail(error instanceof EnsUnavailable ? "UPSTREAM_UNAVAILABLE" : "INTERNAL");
  }
}
