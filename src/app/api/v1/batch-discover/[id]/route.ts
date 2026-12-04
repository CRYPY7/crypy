import { type NextRequest } from "next/server";
import { z } from "zod";
import { classifyDiscovery } from "@/lib/outcomes/classify";
import { DISCOVER_CHUNK, DISCOVER_PRICED } from "@/modules/tools/batch-balance/extras";
import { sameOrigin } from "@/server/auth/request";
import {
  DiscoveryBudgetSpent,
  DiscoveryUnavailable,
  claimRefund,
  giveBackToRun,
  discoverChunk,
  discoveredPrices,
  hasRun,
  takeFromRun,
} from "@/server/batch-scan/discover";
import { readBodyJson } from "@/server/http/body";
import { redactKeys } from "@/server/redact";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { nextUtcMidnight } from "@/lib/plans/plans";
import { requestAccess, returnUse } from "@/server/plans/access";
import { bulkLookupLimiter, clientKey } from "@/server/rate-limit";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("list"),
    chain: z.string().max(32),
    addresses: z.array(address).min(1).max(DISCOVER_CHUNK),
  }),
  z.object({
    action: z.literal("prices"),
    chain: z.string().max(32),
    tokens: z.array(address).min(1).max(DISCOVER_PRICED),
  }),
]);

/**
 * POST /api/v1/batch-discover/{id} — one step of a token discovery run:
 *  - {action: "list", chain, addresses ≤ 20}: the tokens these wallets hold on the chain, added up per token;
 *  - {action: "prices", chain, tokens ≤ 30}: on-chain USD prices of the most widely held tokens.
 * Refusals: "gone" (run ended or unknown: start again), "spent" (the run's wallets are used up), "chain".
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = bulkLookupLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return fail("INVALID_INPUT");
  const parsed = body.safeParse(await readBodyJson(request, 4_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const access = await requestAccess(request);
  const input = parsed.data;
  try {
    if (input.action === "prices") {
      if (!hasRun(id, access.subject)) return ok({ refused: "gone" as const }, { sources: [] });
      return ok({ prices: await discoveredPrices(input.chain, input.tokens) }, { sources: ["rpc"] });
    }
    const wallets = [...new Set(input.addresses.map((a) => a.toLowerCase()))];
    const check = takeFromRun(id, access.subject, input.chain, wallets.length);
    if (check !== "ok") return ok({ refused: check }, { sources: [] });
    try {
      const chunk = await observe("batch-discover", () => discoverChunk(input.chain, wallets), classifyDiscovery);
      return ok(chunk, { sources: ["alchemy", "rpc"] });
    } catch (error) {
      // Nothing was read: the run keeps these wallets for another try.
      giveBackToRun(id, wallets.length);
      if (error instanceof DiscoveryBudgetSpent) {
        // Alchemy's allowance for today is used up: the day's search is given back once.
        if (claimRefund(id)) await returnUse(access.subject, "token-discovery").catch(() => {});
        return ok({ refused: "budget" as const, resetsAt: nextUtcMidnight().toISOString() }, { sources: [] });
      }
      throw error;
    }
  } catch (error) {
    if (!(error instanceof DiscoveryUnavailable))
      console.error(
        `[crypy] token discovery failed: ${redactKeys(error instanceof Error ? error.message : String(error))}`,
      );
    return fail(error instanceof DiscoveryUnavailable ? "UPSTREAM_UNAVAILABLE" : "INTERNAL");
  }
}
