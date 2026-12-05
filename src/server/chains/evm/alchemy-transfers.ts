import "server-only";
import { noteAlchemyLimited, waitForAlchemy } from "./alchemy-pace";
import { BudgetExhaustedError, type Provider, alchemyUnits, budgetExhausted, recordUsage } from "./providers";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";

/**
 * One page of Alchemy's Transfers API (alchemy_getAssetTransfers, free plan, 120 units), metered like every other
 * Alchemy request. Answers are untrusted: callers parse each transfer and drop anything malformed.
 */
export async function assetTransfersPage(
  provider: Provider,
  params: Record<string, unknown>,
  options: { timeoutMs?: number; waitMs?: number } = {},
): Promise<{ transfers: unknown[]; pageKey?: string }> {
  const method = "alchemy_getAssetTransfers";
  if (budgetExhausted(provider)) throw new BudgetExhaustedError(provider.name);
  await waitForAlchemy(alchemyUnits(method), options.waitMs ?? 5_000);
  recordUsage(provider, method);
  const response = await limitedFetch(provider.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [params] }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 429) noteAlchemyLimited();
    discardBody(response);
    throw new Error(`Transfers provider responded ${response.status}`);
  }
  const json = (await response.json()) as { result?: { transfers?: unknown[]; pageKey?: string }; error?: unknown };
  if (json.error || !json.result) throw new Error("Transfers provider error");
  return {
    transfers: Array.isArray(json.result.transfers) ? json.result.transfers : [],
    pageKey: typeof json.result.pageKey === "string" && json.result.pageKey ? json.result.pageKey : undefined,
  };
}
