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

/**
 * Backup sources for a wallet's full transfer history (site health 2026-12-09: Ethereum activity fell back to "recent
 * only" whenever Alchemy's daily budget was used). All speak the same Etherscan-style "account" API. Tried in order:
 *
 *  1. Blockscout's API with a free key (BLOCKSCOUT_API_KEY, dev.blockscout.com, no card: 100,000 credits a day at 20
 *     credits a call, 5 calls a second): about 1,000 pages a day.
 *  2. Etherscan API V2 with the site's free key (ETHERSCAN_API_KEY; 5 calls a second, 100,000 a day, shared with the
 *     contract-source lookups and paced by them). Ethereum is on the free plan.
 *  3. Blockscout's explorer API without a key: measured 2026-12-09 at about 10 calls per half hour per server, so it is
 *     a last resort and rests until the time its 429 answer names.
 *
 * API-cost: free. One page = 5 calls (coins, internal coins, tokens, NFTs, multi-token NFTs). Each answer is untrusted
 * and checked field by field.
 */
export type ExplorerName = "etherscan" | "blockscout";
type Source = "blockscout-key" | "etherscan" | "blockscout";

interface ExplorerChain {
  etherscanChainId: number;
  blockscout: string;
}

/** Chains with a backup history source. Only chains checked by hand are listed. */
const BLOCKSCOUT_API_URL = "https://api.blockscout.com/v2/api";
const CHAINS: Record<string, ExplorerChain> = {
  ethereum: { etherscanChainId: 1, blockscout: "https://eth.blockscout.com/api" },
};

const ETHERSCAN_URL = "https://api.etherscan.io/v2/api";
const TIMEOUT_MS = 10_000;
export const EXPLORER_PAGE_SIZE = 50;

export function explorerHistorySupported(chain: ChainConfig): boolean {
  return chain.key in CHAINS;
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

/** Blockscout pace: at most 4 calls a second from this process (the free key allows 5). */
const blockscoutPace = { second: 0, count: 0 };
async function waitForBlockscout(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const second = Math.floor(Date.now() / 1000);
    if (blockscoutPace.second !== second) Object.assign(blockscoutPace, { second, count: 0 });
    if (blockscoutPace.count < 4) {
      blockscoutPace.count += 1;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

/** A source that answered 429 rests until then (keyless Blockscout names a reset in ms; otherwise 10 minutes). */
const restingUntil = new Map<Source, number>();
const MAX_REST_MS = 30 * 60_000;

/** One list from one explorer: rows, newest first. Throws when the answer isn't a list (busy, refused, error). */
async function readList(
  explorer: Source,
  config: ExplorerChain,
  action: Action,
  owner: string,
  before: number | null,
): Promise<Record<string, unknown>[]> {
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
    params.set("chainid", String(config.etherscanChainId));
    params.set("apikey", key);
    url = `${ETHERSCAN_URL}?${params}`;
  } else if (explorer === "blockscout-key") {
    const key = serverEnv.BLOCKSCOUT_API_KEY;
    if (!key) throw new Error("no Blockscout key");
    await waitForBlockscout();
    params.set("chain_id", String(config.etherscanChainId));
    params.set("apikey", key);
    url = `${BLOCKSCOUT_API_URL}?${params}`;
  } else {
    await waitForBlockscout();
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
      const rest = Number.isFinite(reset) && reset > 0 ? Math.min(reset, MAX_REST_MS) : 10 * 60_000;
      restingUntil.set(explorer, Date.now() + rest);
    }
    discardBody(response);
    throw new Error(`${explorer} answered ${response.status}`);
  }
  const json = (await response.json()) as { message?: unknown; result?: unknown };
  // "No transactions found" comes as an empty list (Etherscan: status 0); errors come as a text result.
  if (!Array.isArray(json.result)) throw new Error(`${explorer}: no list`);
  return json.result.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null);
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
  lists: { action: Action; rows: Record<string, unknown>[] }[],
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
): Promise<{ list: Omit<Transfer, "valueNowUsd">[]; next: number | null; via: ExplorerName }> {
  const config = CHAINS[chain.key];
  if (!config) throw new Error("no backup history source for this chain");
  const order: Source[] = [
    ...(serverEnv.BLOCKSCOUT_API_KEY ? (["blockscout-key"] as const) : []),
    ...(serverEnv.ETHERSCAN_API_KEY ? (["etherscan"] as const) : []),
    "blockscout",
  ];
  let lastError: unknown = null;
  for (const explorer of order) {
    if ((restingUntil.get(explorer) ?? 0) > Date.now()) continue;
    try {
      // Etherscan is paced one call at a time (shared with contract lookups); Blockscout takes them together.
      const lists: { action: Action; rows: Record<string, unknown>[] }[] = [];
      if (explorer === "etherscan")
        for (const action of ACTIONS)
          lists.push({ action, rows: await readList(explorer, config, action, owner, before) });
      else
        lists.push(
          ...(await Promise.all(
            ACTIONS.map(async (action) => ({ action, rows: await readList(explorer, config, action, owner, before) })),
          )),
        );
      return { ...mergeExplorerLists(lists, chain, owner), via: explorer === "etherscan" ? "etherscan" : "blockscout" };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("history explorers unavailable");
}
