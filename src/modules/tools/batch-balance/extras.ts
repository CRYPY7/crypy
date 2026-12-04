/**
 * Batch Balance Scanner extras (Part B): "can't pay gas", ENS names and token discovery. Pure and unit-tested; the
 * page fetches the data (gas from /api/v1/gas, names from /api/v1/batch-ens, holdings from /api/v1/batch-discover).
 */
import { TYPICAL_GAS } from "@/lib/gas/compute";
import type { ScanAsset, ScanRow } from "./results";

/* ---------- Gas ---------- */

/** The part of a Gas Tracker reading used here (GET /api/v1/gas). */
export interface GasReading {
  chain: string;
  speeds: { average: number };
  /** Rollups: estimated Ethereum data fee per action (wei). */
  l1Fees: { sendToken: number } | null;
}

/**
 * Per chain: the coin (wei) one token transfer costs now at the average speed, plus the rollup data fee. A wallet
 * with less than this can't move its tokens without first receiving some coin. An estimate: the wallet shows the
 * real fee.
 */
export function gasNeeds(readings: readonly GasReading[]): Record<string, bigint> {
  const out: Record<string, bigint> = {};
  for (const r of readings) {
    const gwei = r.speeds?.average;
    if (typeof gwei !== "number" || !Number.isFinite(gwei) || gwei < 0) continue;
    const l1 = r.l1Fees?.sendToken;
    const extra = typeof l1 === "number" && Number.isFinite(l1) && l1 > 0 ? BigInt(Math.ceil(l1)) : 0n;
    out[r.chain] = BigInt(Math.ceil(TYPICAL_GAS.sendToken * gwei * 1e9)) + extra;
  }
  return out;
}

export type GasState = "enough" | "short" | "unknown";

/** Whether a row's wallet has the coin for one token transfer; "unknown" when it can't be told. */
export function gasState(row: ScanRow, needs: Readonly<Record<string, bigint>>): GasState {
  const need = needs[row.chain];
  const raw = row.balances.native;
  if (row.status !== "ok" || need === undefined || raw === undefined || raw === null) return "unknown";
  try {
    return BigInt(raw) >= need ? "enough" : "short";
  } catch {
    return "unknown";
  }
}

/** Rows whose wallet holds tokens (or anything) but can't pay for a token transfer. */
export function holdsTokens(row: ScanRow): boolean {
  return Object.entries(row.balances).some(([key, raw]) => key !== "native" && !!raw && raw !== "0");
}

/* ---------- ENS ---------- */

/** Most names looked up per scan (each is one call batched on Ethereum). */
export const MAX_ENS = 2_000;
/** Names per request to /api/v1/batch-ens. */
export const ENS_CHUNK = 200;

/* ---------- Token discovery ---------- */

/** Wallet × chain lookups per request to /api/v1/batch-discover/{id}. */
export const DISCOVER_CHUNK = 10;
/** Tokens priced per chain at the end (most widely held first). */
export const DISCOVER_PRICED = 30;
/** Tokens listed per chain. */
export const DISCOVER_SHOWN = 30;

export interface DiscoveredToken {
  chain: string;
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  /** Likely spam (link or bait words in the name, unreadable). */
  spam: boolean;
  /** Wallets of the sample that hold it. */
  holders: number;
  /** Sum held by the sample (raw, decimal string). */
  total: string;
  usd: number | null;
}

/** One answer of /api/v1/batch-discover/{id} (action "list"). */
export interface DiscoverChunk {
  chain: string;
  wallets: number;
  /** Wallets whose token list couldn't be read. */
  failed: number;
  /** Wallets whose list was longer than the first page (100 tokens): some tokens may be missing. */
  truncated: number;
  tokens: {
    address: string;
    name: string | null;
    symbol: string | null;
    decimals: number | null;
    spam: boolean;
    holders: number;
    total: string;
  }[];
}

export interface DiscoveryState {
  wallets: Record<string, number>;
  failed: Record<string, number>;
  truncated: Record<string, number>;
  tokens: Record<string, DiscoveredToken>;
}

export const emptyDiscovery = (): DiscoveryState => ({ wallets: {}, failed: {}, truncated: {}, tokens: {} });

/** Adds one chunk's holdings to the totals (a token seen in several chunks adds up its holders and amounts). */
export function addChunk(state: DiscoveryState, chunk: DiscoverChunk): DiscoveryState {
  const tokens = { ...state.tokens };
  for (const t of chunk.tokens) {
    const key = `${chunk.chain}|${t.address.toLowerCase()}`;
    const before = tokens[key];
    let total: bigint;
    try {
      total = BigInt(t.total) + BigInt(before?.total ?? "0");
    } catch {
      continue;
    }
    tokens[key] = {
      chain: chunk.chain,
      address: t.address,
      name: t.name ?? before?.name ?? null,
      symbol: t.symbol ?? before?.symbol ?? null,
      decimals: t.decimals ?? before?.decimals ?? null,
      spam: t.spam || (before?.spam ?? false),
      holders: (before?.holders ?? 0) + t.holders,
      total: total.toString(),
      usd: before?.usd ?? null,
    };
  }
  const add = (map: Record<string, number>, n: number) => ({ ...map, [chunk.chain]: (map[chunk.chain] ?? 0) + n });
  return {
    wallets: add(state.wallets, chunk.wallets),
    failed: add(state.failed, chunk.failed),
    truncated: add(state.truncated, chunk.truncated),
    tokens,
  };
}

/** Tokens to price on a chain: the most widely held readable non-spam ones. */
export function toPrice(state: DiscoveryState, chain: string): string[] {
  return ranked(state, chain, false)
    .filter((t) => t.decimals !== null)
    .slice(0, DISCOVER_PRICED)
    .map((t) => t.address);
}

/** Puts USD prices (per lower-case address) on a chain's tokens. */
export function withPrices(state: DiscoveryState, chain: string, prices: Record<string, number>): DiscoveryState {
  const tokens = { ...state.tokens };
  for (const [key, t] of Object.entries(tokens)) {
    if (t.chain !== chain || t.decimals === null) continue;
    const price = prices[t.address.toLowerCase()];
    if (price === undefined) continue;
    tokens[key] = { ...t, usd: amountOf(t.total, t.decimals) * price };
  }
  return { ...state, tokens };
}

function amountOf(raw: string, decimals: number): number {
  const value = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  return Number(value / base) + Number(value % base) / 10 ** decimals;
}

/** A chain's tokens, most holders first, then value; spam last (or left out). */
export function ranked(state: DiscoveryState, chain: string, includeSpam: boolean): DiscoveredToken[] {
  return Object.values(state.tokens)
    .filter((t) => t.chain === chain && (includeSpam || !t.spam))
    .sort((a, b) => Number(a.spam) - Number(b.spam) || b.holders - a.holders || (b.usd ?? -1) - (a.usd ?? -1));
}

/** The scanner's column for a discovered token (one chain). */
export function assetFor(token: DiscoveredToken): ScanAsset | null {
  if (token.decimals === null) return null;
  return {
    key: token.address.toLowerCase(),
    symbol: token.symbol || token.address.slice(0, 8),
    name: token.name ?? "",
    chains: { [token.chain]: { address: token.address, decimals: token.decimals } },
  };
}

/** Whether a token is already a column of the scan (or of the next one). */
export function inScan(token: DiscoveredToken, assets: readonly ScanAsset[]): boolean {
  const address = token.address.toLowerCase();
  return assets.some((a) => a.chains[token.chain]?.address.toLowerCase() === address);
}

/** The wallets to look through: the first `max` distinct addresses that have a successful row on the chain. */
export function sampleWallets(
  rows: readonly ScanRow[],
  chains: readonly string[],
  max: number,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const chain of chains) {
    const seen = new Set<string>();
    for (const row of rows) {
      if (row.chain !== chain || row.status !== "ok") continue;
      const key = row.entry.address.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > max) break;
    }
    out[chain] = [...seen].slice(0, max);
  }
  return out;
}

/* ---------- Balances at a past date ---------- */

/** A datetime-local value ("2026-01-31T14:30") read as UTC, in Unix seconds; null when it isn't one. */
export function pastTimeOf(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}
