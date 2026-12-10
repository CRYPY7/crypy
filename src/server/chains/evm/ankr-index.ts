import "server-only";
import { type Hex, getAddress } from "viem";
import type { ChainConfig, ChainKey } from "@/config/chains";
import { isBackground, isStatementWork } from "@/server/background";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import {
  type Provider,
  ankrProvider,
  budgetExhausted,
  budgetShareUsed,
  noteQuotaUsedUp,
  recordUsage,
} from "./providers";

/**
 * Ankr's Advanced API: the second index of wallets' tokens and transfers, used only when Alchemy can't answer (its
 * daily budget is used up, or it fails). It works with the Ankr key already in the *_RPC_URLS lists (Freemium plan)
 * and covers all eight EVM chains. Checked live 2026-12-10 on three busy wallets and six chains: every token Alchemy
 * listed except one on some chains, and the same amounts for nearly all.
 *
 * API-cost: free. 700 of the plan's 200M monthly credits a call, counted in Ankr's daily limit (provider-plans.ts). The
 * index stops at INDEX_SHARE of the day, so Ankr's ordinary node reads keep the rest. The plan allows about 30 of these
 * calls a minute: CRYPY makes at most 25 per process, for visitors only (background work goes without).
 *
 * Answers are untrusted: callers check every field, and token amounts are read again from the chain.
 */
const TIMEOUT_MS = 12_000;
const MAX_CHARS = 12_000_000;
const PER_MINUTE = 25;
/** History pages (3 calls each) leave the rest of the minute to token lists (1 call a wallet). */
const HISTORY_PER_MINUTE = 18;
const INDEX_SHARE = 0.7;

const NAMES: Record<ChainKey, string> = {
  ethereum: "eth",
  bsc: "bsc",
  base: "base",
  arbitrum: "arbitrum",
  polygon: "polygon",
  optimism: "optimism",
  avalanche: "avalanche",
  linea: "linea",
};

const state = { calls: [] as number[], restUntil: 0 };

/** Test helper. */
export function resetAnkrIndex(): void {
  state.calls = [];
  state.restUntil = 0;
  lists.clear();
}

function usable(provider: Provider | null, calls: number, perMinute: number, now = Date.now()): provider is Provider {
  if (!provider || isBackground() || now < state.restUntil) return false;
  // A statement may use the part of the day kept for it (ANKR_STATEMENT_SHARE).
  if (budgetExhausted(provider) || (!isStatementWork() && budgetShareUsed(provider) >= INDEX_SHARE)) return false;
  state.calls = state.calls.filter((t) => now - t < 60_000);
  return state.calls.length + calls <= perMinute;
}

/** Whether an Ankr key is set up (not whether it can answer right now). */
export const ankrIndexConfigured = (): boolean => ankrProvider() !== null;

async function ask(provider: Provider, method: string, params: Record<string, unknown>): Promise<unknown> {
  recordUsage(provider, method);
  const response = await limitedFetch(provider.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 402) noteQuotaUsedUp(provider);
    // 429: the per-minute limit. 401/403: this key has no Advanced API.
    else if (response.status === 429) state.restUntil = Date.now() + 60_000;
    else if (response.status === 401 || response.status === 403) state.restUntil = Date.now() + 30 * 60_000;
    discardBody(response);
    throw new Error(`Ankr index answered ${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_CHARS) throw new Error("Ankr index answer too large");
  const json = JSON.parse(text) as { result?: unknown };
  if (!json.result || typeof json.result !== "object") throw new Error("Ankr index: no result");
  return json.result;
}

/** Books `calls` calls at once, so half a page is never paid for. */
function book(calls: number, perMinute = PER_MINUTE): Provider {
  const provider = ankrProvider();
  if (!usable(provider, calls, perMinute)) throw new Error("Ankr index not available now");
  const now = Date.now();
  for (let i = 0; i < calls; i++) state.calls.push(now);
  return provider;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const rowsOf = (result: unknown, key: string): Record<string, unknown>[] => {
  const list = (result as Record<string, unknown>)[key];
  if (!Array.isArray(list)) throw new Error("Ankr index: no list");
  return list.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null);
};

// ---- Token lists ------------------------------------------------------------------------------------

/** Contracts of the tokens a wallet holds, most valuable first, per chain name. */
type TokenList = { byChain: Map<string, Hex[]>; more: boolean };
const lists = new Map<string, { at: number; list: Promise<TokenList> }>();
const LIST_KEEP_MS = 120_000;

/** The token contracts this wallet holds on this chain. One call covers every chain, shared for two minutes. */
export async function ankrTokenContracts(chain: ChainConfig, owner: string): Promise<{ tokens: Hex[]; more: boolean }> {
  const now = Date.now();
  for (const [key, entry] of lists) if (now - entry.at > LIST_KEEP_MS) lists.delete(key);
  const key = owner.toLowerCase();
  let entry = lists.get(key);
  if (!entry) {
    const provider = book(1);
    const list = ask(provider, "ankr_getAccountBalance", {
      blockchain: Object.values(NAMES),
      walletAddress: getAddress(owner),
      onlyWhitelisted: false,
      pageSize: 10_000,
    }).then((result): TokenList => {
      const byChain = new Map<string, Hex[]>();
      for (const row of rowsOf(result, "assets")) {
        const { blockchain, contractAddress } = row;
        if (typeof blockchain !== "string" || typeof contractAddress !== "string" || !ADDRESS.test(contractAddress))
          continue;
        byChain.set(blockchain, [...(byChain.get(blockchain) ?? []), getAddress(contractAddress)]);
      }
      return { byChain, more: Boolean((result as { nextPageToken?: unknown }).nextPageToken) };
    });
    entry = { at: now, list };
    lists.set(key, entry);
    list.catch(() => lists.delete(key));
  }
  const { byChain, more } = await entry.list;
  return { tokens: [...new Set(byChain.get(NAMES[chain.key]) ?? [])], more };
}

// ---- Transfer history ---------------------------------------------------------------------------------

/** Ankr's three transfer lists in the shape of an Etherscan-style explorer's rows (explorer-history.ts). */
export interface AnkrHistory {
  coins: Record<string, unknown>[];
  tokens: Record<string, unknown>[];
  nfts: Record<string, unknown>[];
}

const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
/** "0x1f" → "31"; "" for anything else. */
const fromHex = (v: unknown): string =>
  typeof v === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(v) ? BigInt(v).toString() : "";

export async function ankrHistory(
  chain: ChainConfig,
  owner: string,
  before: number | null,
  pageSize: number,
): Promise<AnkrHistory> {
  const provider = book(3, HISTORY_PER_MINUTE);
  const params = {
    blockchain: [NAMES[chain.key]],
    address: [getAddress(owner)],
    descOrder: true,
    pageSize,
    ...(before === null ? {} : { fromBlock: 0, toBlock: before }),
  };
  const [coins, tokens, nfts] = await Promise.all([
    ask(provider, "ankr_getTransactionsByAddress", { ...params, includeLogs: false }),
    ask(provider, "ankr_getTokenTransfers", params),
    ask(provider, "ankr_getNftTransfers", params),
  ]);
  const transfer = (r: Record<string, unknown>) => ({
    blockNumber: text(r.blockHeight),
    timeStamp: text(r.timestamp),
    hash: text(r.transactionHash),
    from: text(r.fromAddress),
    to: text(r.toAddress),
    contractAddress: text(r.contractAddress),
    logIndex: text(r.logIndex),
  });
  return {
    coins: rowsOf(coins, "transactions").map((r) => ({
      blockNumber: fromHex(r.blockNumber),
      timeStamp: fromHex(r.timestamp),
      hash: text(r.hash),
      from: text(r.from),
      to: text(r.to),
      value: fromHex(r.value),
      isError: r.status === "0x0" ? "1" : "0",
    })),
    tokens: rowsOf(tokens, "transfers").map((r) => ({
      ...transfer(r),
      value: text(r.valueRawInteger),
      tokenSymbol: text(r.tokenSymbol),
      tokenDecimal: text(r.tokenDecimals),
    })),
    nfts: rowsOf(nfts, "transfers").map((r) => ({
      ...transfer(r),
      tokenID: text(r.tokenId),
      tokenValue: text(r.value),
      tokenSymbol: text(r.collectionSymbol),
    })),
  };
}

// ---- One token's transfers ----------------------------------------------------------------------------

/**
 * Every transfer of one token a wallet made or received between two blocks, in `ankrHistory`'s row shape, for the Wallet
 * Statement when Alchemy's index can't answer. Ankr ignores its contract filter (checked 2026-12-10), so other tokens are
 * dropped here. Throws when the whole range can't be listed: part of it must never pass for all of it.
 */
export async function ankrTokenRows(
  chain: ChainConfig,
  owner: string,
  token: string,
  fromBlock: number,
  toBlock: number,
  maxPages: number,
): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await ask(book(1), "ankr_getTokenTransfers", {
      blockchain: [NAMES[chain.key]],
      address: [getAddress(owner)],
      fromBlock,
      toBlock,
      descOrder: false,
      pageSize: 1_000,
      ...(pageToken ? { pageToken } : {}),
    });
    for (const r of rowsOf(result, "transfers"))
      if (text(r.contractAddress).toLowerCase() === token.toLowerCase())
        out.push({
          block: text(r.blockHeight),
          time: text(r.timestamp),
          hash: text(r.transactionHash),
          from: text(r.fromAddress),
          to: text(r.toAddress),
          logIndex: text(r.logIndex),
          value: text(r.valueRawInteger),
        });
    const next = (result as { nextPageToken?: unknown }).nextPageToken;
    pageToken = typeof next === "string" && next ? next : undefined;
    if (!pageToken) return out;
  }
  throw new Error("Ankr index: too many transfers");
}

// ---- Transactions a wallet sent ---------------------------------------------------------------------

/** One mined transaction the wallet sent, with its exact fee. */
export interface AnkrSentTx {
  hash: string;
  block: number;
  time: number | null;
  txIndex: number | null;
  to: string | null;
  value: bigint;
  failed: boolean;
  /** Null where the fee has parts this list doesn't show (blob transactions). */
  fee: bigint | null;
}

const asBig = (v: unknown): bigint | null => {
  const d = fromHex(v);
  return d === "" ? null : BigInt(d);
};

/** One row of ankr_getTransactionsByAddress; null for someone else's transaction or a malformed row. */
export function parseAnkrSentTx(raw: Record<string, unknown>, owner: string): AnkrSentTx | null {
  const block = asBig(raw.blockNumber);
  const value = asBig(raw.value);
  if (typeof raw.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(raw.hash) || block === null || value === null)
    return null;
  if (typeof raw.from !== "string" || raw.from.toLowerCase() !== owner.toLowerCase()) return null;
  if (raw.status !== "0x0" && raw.status !== "0x1") return null;
  const used = asBig(raw.gasUsed);
  const price = asBig(raw.gasPrice);
  const index = asBig(raw.transactionIndex);
  const time = asBig(raw.timestamp);
  return {
    hash: raw.hash.toLowerCase(),
    block: Number(block),
    time: time === null ? null : Number(time),
    txIndex: index === null ? null : Number(index),
    to: typeof raw.to === "string" && ADDRESS.test(raw.to) && !/^0x0{40}$/.test(raw.to) ? raw.to.toLowerCase() : null,
    value,
    failed: raw.status === "0x0",
    fee: used === null || price === null || raw.type === "0x3" ? null : used * price,
  };
}

/**
 * The transactions a wallet sent between two blocks, failed ones included (Alchemy's index leaves those out), with
 * their fees: one call for 1,000 of the wallet's transactions instead of one receipt each. Stops early at Ankr's pace
 * or on an error, so callers must check what is missing against the blockchain's own count.
 */
export async function ankrSentTxs(
  chain: ChainConfig,
  owner: string,
  fromBlock: number,
  toBlock: number,
  maxPages: number,
): Promise<AnkrSentTx[]> {
  const out = new Map<string, AnkrSentTx>();
  let pageToken: string | undefined;
  try {
    for (let page = 0; page < maxPages; page++) {
      const result = await ask(book(1), "ankr_getTransactionsByAddress", {
        blockchain: [NAMES[chain.key]],
        address: [getAddress(owner)],
        fromBlock,
        toBlock,
        descOrder: false,
        pageSize: 1_000,
        includeLogs: false,
        ...(pageToken ? { pageToken } : {}),
      });
      for (const row of rowsOf(result, "transactions")) {
        const tx = parseAnkrSentTx(row, owner);
        if (tx && tx.block >= fromBlock && tx.block <= toBlock) out.set(tx.hash, tx);
      }
      const next = (result as { nextPageToken?: unknown }).nextPageToken;
      pageToken = typeof next === "string" && next ? next : undefined;
      if (!pageToken) break;
    }
  } catch {
    // What was read so far is still right.
  }
  return [...out.values()];
}
