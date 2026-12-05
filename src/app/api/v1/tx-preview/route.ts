import { type NextRequest } from "next/server";
import type { Hex } from "viem";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { classifyPreview } from "@/lib/outcomes/classify";
import { MAX_DATA } from "@/lib/tx-preview/request";
import { fail, ok } from "@/server/http/response";
import { takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, previewLimiter } from "@/server/rate-limit";
import { SimulationUnavailable, previewTransaction } from "@/server/tx-preview/service";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);

const body = z.object({
  chain: z.string().max(32),
  from: address,
  to: address,
  value: z.string().regex(/^\d{1,78}$/),
  data: z
    .string()
    .max(MAX_DATA)
    .regex(/^0x(?:[0-9a-fA-F]{2})*$/),
  gas: z
    .string()
    .regex(/^\d{1,9}$/)
    .nullable()
    .optional(),
  delegation: z.boolean().optional(),
});

/**
 * POST /api/v1/tx-preview {chain, from, to, value, data, gas?, delegation?} → what the transaction would do if it
 * were sent now (Transaction Preview). It is simulated on public nodes with eth_simulateV1: nothing is
 * signed or sent, and the request is neither stored nor logged.
 */
export async function POST(request: NextRequest) {
  const limit = previewLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_DATA + 2_000) return fail("INVALID_INPUT");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("INVALID_INPUT");
  }
  const parsed = body.safeParse(json);
  const chain = parsed.success ? getChain(parsed.data.chain) : undefined;
  if (!parsed.success || !chain || chain.status !== "live" || chain.family !== "evm" || !chain.capabilities.simulate)
    return fail("INVALID_INPUT");
  const input = parsed.data;
  const value = BigInt(input.value);
  if (value >= 2n ** 256n) return fail("INVALID_INPUT");
  if (!(await takeDailyLookup(request, "txPreviewsPerDay"))) return fail("DAILY_LIMIT");
  try {
    const preview = await observe(
      "tx-preview",
      () =>
        previewTransaction(chain, {
          from: input.from,
          to: input.to,
          value,
          data: input.data.toLowerCase() as Hex,
          gas: input.gas ? BigInt(input.gas) : null,
          delegation: input.delegation ?? false,
        }),
      classifyPreview,
    );
    return ok(preview, { sources: ["eth_simulateV1", "sourcify", "scamsniffer-scam-database", "crypy"] });
  } catch (error) {
    return fail(error instanceof SimulationUnavailable ? "UPSTREAM_UNAVAILABLE" : "INTERNAL");
  }
}
