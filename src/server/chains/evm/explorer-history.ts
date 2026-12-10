import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { completeAbove } from "@/lib/activity/evaluate";
import type { Transfer } from "@/lib/activity/types";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { waitForEtherscanSlot } from "@/server/contracts/etherscan";
import { serverEnv } from "@/server/env";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { ankrHistory, ankrIndexConfigured } from "./ankr-index";
import { type Provider, budgetExhausted, recordUsage } from "./providers";

/**
 * Backup sources for a wallet's full transfer history (site health 2026-12-09: Ethereum activity fell back to "recent
 * only" whenever Alchemy's daily budget was used). All speak the same Etherscan-style "account" API. Tried in order:
 *
 *  1. Etherscan API V2 with the site's free key (ETHERSCAN_API_KEY; 3 calls a second, 100,000 a day, shared with the
 *     contract-source lookups and paced by them), on the chains its free plan covers. First because it has the larger
 *     daily allowance.
 *  2. Blockscout's API with a free key (BLOCKSCOUT_API_KEY, dev.blockscout.com, no card: 100,000 credits a day at 20
 *     credits a call, 5 calls a second): about 900 pages a day. Counted like an RPC provider's plan (provider-plans.ts),
 *     so all processes share one daily count, restarts keep it and the admin page shows it.
 *  3. Ankr's index (ankr-index.ts) with the Ankr key from the *_RPC_URLS lists: every chain, 3 calls a page (it has no
 *     internal transfers, and the page says so). The only source for BNB Chain, Base, Avalanche and Linea.
 *  4. Blockscout's explorer API without a key: measured 2026-12-09 at about 10 calls per half hour per server, so it is
 *     a last resort and rests until the time its 429 answer names.
 *
 * API-cost: free. One explorer page = 5 calls (coins, internal coins, tokens, NFTs, multi-token NFTs). Each answer is untrusted
 * and checked field by field.
 */
export type ExplorerName = "etherscan" | "blockscout" | "ankr";
type Source = "etherscan" | "blockscout-key" | "ankr" | "blockscout";

interface ExplorerChain {
  chainId: number;
  /** Etherscan's free plan has this chain's account lists. */
  etherscanFree: boolean;
  /** Blockscout's free key has this chain. */
  blockscoutFree: boolean;
  /** The chain's public Blockscout explorer where it answers servers without a key; null where it doesn't. */
  blockscout: string | null;
}

/**
 * Chains with a backup history source (checked 2026-12-10 against docs.etherscan.io/supported-chains and Blockscout's
 * own chain list, api.blockscout.com/api/json/config; keyed Blockscout confirmed with the owner's free key on chains 1,
 * 42161 and 10, while 137 answered 402: Polygon needs a paid Blockscout plan). Chains not here have only Ankr: BNB Chain and Avalanche (not served by Blockscout,
 * paid on Etherscan), Base (paid on both), Linea (not served by Blockscout). The public Arbitrum and Polygon
 * Blockscout explorers answer servers with a browser check.
 */
const CHAINS: Record<string, ExplorerChain> = {
  ethereum: { chainId: 1, etherscanFree: true, blockscoutFree: true, blockscout: "https://eth.blockscout.com/api" },
  arbitrum: { chainId: 42161, etherscanFree: true, blockscoutFree: true, blockscout: null },
  polygon: { chainId: 137, etherscanFree: true, blockscoutFree: false, blockscout: null },
  optimism: { chainId: 10, etherscanFree: false, blockscoutFree: true, blockscout: "https://explorer.optimism.io/api" },
};

const BLOCKSCOUT_API_URL = "https://api.blockscout.com/v2/api";
const ETHERSCAN_URL = "https://api.etherscan.io/v2/api";
const TIMEOUT_MS = 10_000;
export const EXPLORER_PAGE_SIZE = 50;

/** The keyed Blockscout account in the provider meter (its plan is in provider-plans.ts). */
const BLOCKSCOUT: Provider = { name: "blockscout.com", kind: "extra", url: BLOCKSCOUT_API_URL };

/** The sources to try for this chain, in order. Exported for tests. */
export function explorerSources(chainKey: string): Source[] {
  const config = CHAINS[chainKey];
  return [
    ...(config?.etherscanFree && serverEnv.ETHERSCAN_API_KEY ? (["etherscan"] as const) : []),
    ...(config?.blockscoutFree && serverEnv.BLOCKSCOUT_API_KEY ? (["blockscout-key"] as const) : []),
    ...(ankrIndexConfigured() ? (["ankr"] as const) : []),
    ...(config?.blockscout ? (["blockscout"] as const) : []),
  ];
}

export function explorerHistorySupported(chain: ChainConfig): boolean {
  return explorerSources(chain.key).length > 0;
}

type Action = "txlist" | "txlistinternal" | "tokentx" | "tokennfttx" | "token1155tx";
const ACTIONS: Action[] = ["txlist", "txlistinternal", "tokentx", "tokennfttx", "token1155tx"];

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const DIGITS = /^\d{1,78}$/;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const int = (v: unknown): number | null => {
  const s = str(v);
  if (!/^\d{1,15}$/.test(s)) return null;
  return Number(s);
};

/**
 * Blockscout pace: one call every 250 ms from this process (the free key allows 5 a second). A page books its calls
 * together, so a page that would wait too long spends nothing and the next source is asked.
 */
const CALL_GAP_MS = 250;
const MAX_QUEUE_MS = 6_000;
const blockscoutPace = { nextAt: 0 };
/** Start times for `calls` calls, or null when the queue is too long. Exported for tests. */
export function bookBlockscout(calls: number, now = Date.now()): number[] | null {
  const first = Math.max(now, blockscoutPace.nextAt);
  if (first - now > MAX_QUEUE_MS) return null;
  blockscoutPace.nextAt = first + calls * CALL_GAP_MS;
  return Array.from({ length: calls }, (_, i) => first + i * CALL_GAP_MS);
}

/**
 * A source that refused rests until then: after a 429 until the time it names, else 10 minutes (without a key) or one
 * minute (with a key: a per-second limit). The keyless explorers rest one by one (each has its own limit).
 */
const restingUntil = new Map<string, number>();
const MAX_REST_MS = 30 * 60_000;
/** A chain the key's plan refuses (402) rests alone: the other chains go on. */
const refusedKey = (config: ExplorerChain) => `blockscout-key:${config.chainId}`;
const restKey = (source: Source, config: ExplorerChain) =>
  source === "blockscout" ? `${source}:${config.chainId}` : source;

/** Test helper. */
export function resetExplorers(): void {
  restingUntil.clear();
  blockscoutPace.nextAt = 0;
}

interface ExplorerList {
  action: Action;
  rows: Record<string, unknown>[];
  /** False when the explorer says it hasn't processed everything in the range yet (Blockscout's status 2). */
  complete?: boolean;
}

const sleepUntil = (at: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, at - Date.now())));

/** One list from one explorer: rows, newest first. Throws when the answer isn't a list (busy, refused, error). */
async function readList(
  explorer: Source,
  config: ExplorerChain,
  action: Action,
  owner: string,
  before: number | null,
  startAt: number,
): Promise<ExplorerList> {
  const params = new URLSearchParams({
    module: "account",
    action,
    address: owner,
    startblock: "0",
    endblock: before === null ? "999999999" : String(before),
    page: "1",
    offset: String(EXPLORER_PAGE_SIZE),
    sort: "desc",
  });
  let url: string;
  if (explorer === "etherscan") {
    const key = serverEnv.ETHERSCAN_API_KEY;
    if (!key) throw new Error("no Etherscan key");
    if (!(await waitForEtherscanSlot())) throw new Error("Etherscan busy");
    params.set("chainid", String(config.chainId));
    params.set("apikey", key);
    url = `${ETHERSCAN_URL}?${params}`;
  } else if (explorer === "blockscout-key") {
    const key = serverEnv.BLOCKSCOUT_API_KEY;
    if (!key) throw new Error("no Blockscout key");
    await sleepUntil(startAt);
    // Another page may have used the day up, or been refused, while this call waited its turn.
    if (budgetExhausted(BLOCKSCOUT)) throw new Error("Blockscout's daily credits are used up");
    recordUsage(BLOCKSCOUT, action);
    params.set("chain_id", String(config.chainId));
    params.set("apikey", key);
    url = `${BLOCKSCOUT_API_URL}?${params}`;
  } else {
    if (!config.blockscout) throw new Error("no public Blockscout for this chain");
    await sleepUntil(startAt);
    url = `${config.blockscout}?${params}`;
  }
  const response = await limitedFetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 429) {
      const reset = Number(response.headers.get("x-ratelimit-reset"));
      const unnamed = explorer === "blockscout" ? 10 * 60_000 : 60_000;
      const rest = Number.isFinite(reset) && reset > 0 ? Math.min(reset, MAX_REST_MS) : unnamed;
      restingUntil.set(restKey(explorer, config), Date.now() + rest);
    } else if (explorer === "blockscout-key" && response.status === 402) {
      // The plan doesn't include this chain, or the day's credits are gone: this chain skips it until the next UTC day.
      restingUntil.set(refusedKey(config), new Date().setUTCHours(24, 0, 0, 0));
    } else if (response.status === 401 || response.status === 403) {
      // A wrong or disabled key, or a browser check: no point in asking on every page.
      restingUntil.set(restKey(explorer, config), Date.now() + MAX_REST_MS);
    }
    discardBody(response);
    throw new Error(`${explorer} answered ${response.status}`);
  }
  const json = (await response.json()) as { status?: unknown; message?: unknown; result?: unknown };
  // "No transactions found" comes as an empty list (Etherscan: status 0); errors come as a text result.
  if (!Array.isArray(json.result)) throw new Error(`${explorer}: no list`);
  return {
    action,
    rows: json.result.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null),
    complete: str(json.status) !== "2",
  };
}

/** One explorer row → CRYPY transfer; null for anything unusable, failed or not this wallet's. Exported for tests. */
export function parseExplorerRow(
  action: Action,
  row: Record<string, unknown>,
  chain: ChainConfig,
  owner: string,
): Omit<Transfer, "valueNowUsd"> | null {
  const block = int(row.blockNumber);
  const hash = str(row.hash) || str(row.transactionHash);
  const from = str(row.from);
  const to = str(row.to);
  if (block === null || !HASH.test(hash) || !ADDRESS.test(from) || !ADDRESS.test(to)) return null;
  if (str(row.isError) === "1") return null;
  const me = owner.toLowerCase();
  const fromMe = from.toLowerCase() === me;
  const toMe = to.toLowerCase() === me;
  if (!fromMe && !toMe) return null;
  const time = int(row.timeStamp);
  const base = {
    chain: chain.key,
    hash,
    block,
    time,
    direction: (fromMe && toMe ? "self" : fromMe ? "out" : "in") as Transfer["direction"],
    from: getAddress(from),
    to: getAddress(to),
  };
  const contract = str(row.contractAddress);
  const token = ADDRESS.test(contract) ? getAddress(contract) : null;
  const symbol = sanitizeTokenText(str(row.tokenSymbol), 24) || "?";
  const tokenId = DIGITS.test(str(row.tokenID)) ? str(row.tokenID) : null;
  const logIndex = str(row.logIndex);
  switch (action) {
    case "txlist":
    case "txlistinternal": {
      const value = str(row.value);
      if (!DIGITS.test(value)) return null;
      const internal = action === "txlistinternal";
      // Internal calls that move no coin aren't transfers (Alchemy's index leaves them out too).
      if (internal && BigInt(value) === 0n) return null;
      const trace = str(row.traceId) || str(row.index) || `${from}:${to}:${value}`;
      return {
        ...base,
        id: (internal ? `${hash}:internal:${trace}` : `${hash}:external`).slice(0, 120),
        kind: "coin",
        internal,
        asset: { address: null, symbol: chain.nativeSymbol, decimals: chain.nativeDecimals, tokenId: null },
        amount: value,
      };
    }
    case "tokentx": {
      const value = str(row.value);
      const decimals = int(row.tokenDecimal);
      if (!token || !DIGITS.test(value)) return null;
      return {
        ...base,
        id: `${hash}:${logIndex || `${token}:${from}:${to}:${value}`}`.slice(0, 120),
        kind: "token",
        internal: false,
        asset: {
          address: token,
          symbol,
          decimals: decimals !== null && decimals <= 255 ? decimals : null,
          tokenId: null,
        },
        amount: value,
      };
    }
    case "tokennfttx":
    case "token1155tx": {
      if (!token) return null;
      const amount = action === "token1155tx" ? str(row.tokenValue) : "1";
      return {
        ...base,
        id: `${hash}:${logIndex || `${token}:${tokenId}`}:nft`.slice(0, 120),
        kind: "nft",
        internal: false,
        asset: { address: token, symbol, decimals: 0, tokenId },
        amount: DIGITS.test(amount) ? amount : "1",
      };
    }
  }
}

/** Raw lists → one page, newest first, cut where every full list is complete (same paging as Alchemy's). */
export function mergeExplorerLists(
  lists: ExplorerList[],
  chain: ChainConfig,
  owner: string,
): { list: Omit<Transfer, "valueNowUsd">[]; next: number | null } {
  const cut = completeAbove(
    lists.map(({ rows }) => ({
      blocks: rows.flatMap((r) => {
        const b = int(r.blockNumber);
        return b === null ? [] : [b];
      }),
      full: rows.length >= EXPLORER_PAGE_SIZE,
    })),
  );
  const seen = new Set<string>();
  let list = lists
    .flatMap(({ action, rows }) => rows.map((row) => parseExplorerRow(action, row, chain, owner)))
    .filter((t): t is Omit<Transfer, "valueNowUsd"> => t !== null && (seen.has(t.id) ? false : (seen.add(t.id), true)));
  let next: number | null = null;
  if (cut !== null) {
    const above = list.filter((t) => t.block > cut);
    if (above.length === 0) next = cut - 1;
    else {
      list = above;
      next = cut;
    }
  }
  list.sort((x, y) => y.block - x.block);
  return { list, next };
}

/** A page of the wallet's history from the first explorer that answers every list; throws when none does. */
export async function explorerHistoryPage(
  chain: ChainConfig,
  owner: string,
  before: number | null,
): Promise<{
  list: Omit<Transfer, "valueNowUsd">[];
  next: number | null;
  via: ExplorerName;
  /** Internal transfers are all in (false: the explorer says some aren't processed yet). */
  internalComplete: boolean;
}> {
  const config = CHAINS[chain.key];
  let lastError: unknown = null;
  for (const explorer of explorerSources(chain.key)) {
    if (explorer === "ankr") {
      try {
        const { coins, tokens, nfts } = await ankrHistory(chain, owner, before, EXPLORER_PAGE_SIZE);
        const lists: ExplorerList[] = [
          { action: "txlist", rows: coins },
          { action: "tokentx", rows: tokens },
          // One mixed list of single and multi-token NFTs, read with the rows' own amounts.
          { action: "token1155tx", rows: nfts },
        ];
        return { ...mergeExplorerLists(lists, chain, owner), via: "ankr", internalComplete: false };
      } catch (error) {
        lastError = error;
        continue;
      }
    }
    if (!config) continue;
    if ((restingUntil.get(restKey(explorer, config)) ?? 0) > Date.now()) continue;
    if (
      explorer === "blockscout-key" &&
      (budgetExhausted(BLOCKSCOUT) || (restingUntil.get(refusedKey(config)) ?? 0) > Date.now())
    )
      continue;
    try {
      // Etherscan is paced one call at a time (shared with contract lookups); Blockscout's calls are booked together.
      let lists: ExplorerList[] = [];
      if (explorer === "etherscan")
        for (const action of ACTIONS) lists.push(await readList(explorer, config, action, owner, before, 0));
      else {
        const times = bookBlockscout(ACTIONS.length);
        if (!times) throw new Error("Blockscout busy");
        lists = await Promise.all(
          ACTIONS.map((action, i) => readList(explorer, config, action, owner, before, times[i]!)),
        );
      }
      return {
        ...mergeExplorerLists(lists, chain, owner),
        via: explorer === "etherscan" ? "etherscan" : "blockscout",
        internalComplete: lists.every((l) => l.complete !== false),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("history explorers unavailable");
}
