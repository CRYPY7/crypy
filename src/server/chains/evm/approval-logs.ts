import "server-only";
import { createPublicClient, pad } from "viem";
import type { ChainConfig } from "@/config/chains";
import {
  APPROVAL_FOR_ALL_TOPIC,
  APPROVAL_TOPIC,
  type FullHistoryCoverage,
  type FullHistoryLead,
  type RangeAnswer,
  type RawApprovalLog,
  leadsFromLogs,
  searchAllRanges,
  tooManyResults,
} from "@/lib/approvals/full-history";
import { alchemyPlan } from "./alchemy-current";
import { alchemyProvider, budgetExhausted, meteredHttp } from "./providers";

/**
 * Pro: the wallet's whole approval history on one chain from Alchemy's eth_getLogs (owner decision 2026-12-08).
 * Pay As You Go only: its eth_getLogs has no block-range limit (the free plan allows 10 blocks). Cost: 60 compute
 * units a search; most wallets need one search, very busy ones a few (each answer holds at most 10,000 events), at most
 * MAX_SEARCHES (720 units, about $0.0004). Every search goes through the metered transport, so it stays inside the
 * day's Alchemy budget and pace; when Alchemy can't take it, the search is skipped and the usual checks still run.
 * The caller enforces the plan: this is called only for Pro.
 */
const MAX_SEARCHES = 12;
/** Leads kept (newest first); each is one allowance read in the list's multicall. */
export const MAX_FULL_LEADS = 800;
const SEARCH_TIMEOUT_MS = 12_000;
/**
 * The whole search's time. Busy wallets on BNB Chain hit Alchemy's 10 s query limit on the first search (checked
 * 2026-12-08: "Query timeout exceeded … this block range should work: [0x0, …]"); the newer part is then searched, and
 * the page says how far back the search reached when time runs out.
 */
export const FULL_SEARCH_MS = 13_000;
/** A search isn't started with less time than this left. */
const MIN_SEARCH_MS = 1_500;

export interface FullHistoryResult {
  coverage: FullHistoryCoverage;
  leads: FullHistoryLead[];
}

export async function fullHistoryApprovals(
  chain: ChainConfig,
  owner: `0x${string}`,
  head: bigint,
): Promise<FullHistoryResult> {
  const provider = alchemyProvider(chain);
  if (!provider || !alchemyPlan.wideLogs || budgetExhausted(provider))
    return { coverage: { status: "unavailable" }, leads: [] };
  const client = createPublicClient({ transport: meteredHttp(provider, SEARCH_TIMEOUT_MS, "wait") });
  const ownerTopic = pad(owner).toLowerCase();
  const deadline = Date.now() + FULL_SEARCH_MS;
  const search = async (from: bigint, to: bigint): Promise<RangeAnswer> => {
    const left = deadline - Date.now();
    if (left < MIN_SEARCH_MS) return { kind: "failed" };
    try {
      const request = client.request({
        method: "eth_getLogs",
        params: [
          {
            fromBlock: `0x${from.toString(16)}`,
            toBlock: `0x${to.toString(16)}`,
            topics: [[APPROVAL_TOPIC, APPROVAL_FOR_ALL_TOPIC], ownerTopic as `0x${string}`],
          },
        ],
      });
      const logs = await Promise.race([
        request,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), left).unref?.()),
      ]);
      return Array.isArray(logs) ? { kind: "ok", logs: logs as unknown as RawApprovalLog[] } : { kind: "failed" };
    } catch (error) {
      const text = error instanceof Error ? `${error.message} ${(error as { details?: string }).details ?? ""}` : "";
      const tooMany = tooManyResults(text);
      return tooMany ? { kind: "too-many", fits: tooMany.fits } : { kind: "failed" };
    }
  };
  const { logs, coverage } = await searchAllRanges(search, head, MAX_SEARCHES, deadline - MIN_SEARCH_MS);
  return { coverage, leads: leadsFromLogs(logs, MAX_FULL_LEADS) };
}
