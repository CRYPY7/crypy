/**
 * Saved scan lists (Bulk scan Pro, X-28; owner decisions 2026-12-03): a Pro member keeps wallet lists on the account,
 * re-scans them with one click or on a schedule, and sees (and can be alerted about) what changed between scans.
 *
 * Pure and browser-safe: the page and the server share these rules.
 */
import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { LIMITS } from "@/lib/plans/plans";

export const MAX_LISTS = LIMITS.pro.savedLists;
export const MAX_LIST_WALLETS = 10_000;
/** Daily re-scans only for lists up to this size (free providers' capacity); weekly works at any size. */
export const DAILY_MAX_WALLETS = 2_000;
/** Results kept per list (older ones are deleted). */
export const KEEP_RESULTS = 5;
/** "Scan now" at most this often per list. */
export const RUN_NOW_GAP_MS = 10 * 60_000;
export const MAX_LIST_TOKENS = 5;
export const MAX_NAME = 60;

export type Schedule = "off" | "daily" | "weekly";
export const SCHEDULES: Schedule[] = ["off", "weekly", "daily"];

const DAY = 86_400_000;

/** When a list on `schedule` should run next, counting from `from` (null when it doesn't repeat). */
export function nextRunAt(schedule: Schedule, from: Date): Date | null {
  if (schedule === "daily") return new Date(from.getTime() + DAY);
  if (schedule === "weekly") return new Date(from.getTime() + 7 * DAY);
  return null;
}

/** Whether `schedule` is allowed for a list of `wallets` wallets. */
export function scheduleAllowed(schedule: Schedule, wallets: number): boolean {
  return schedule !== "daily" || wallets <= DAILY_MAX_WALLETS;
}

const evmAddress = z.string().refine((a) => isAddress(a, { strict: false }), "address");
const name = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim())
  .pipe(z.string().min(1).max(MAX_NAME));

const label = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim())
    .pipe(z.string().min(1).max(max));

export const listAsset = z.object({
  key: z.string().max(80),
  symbol: label(20),
  name: label(60),
  chains: z.record(
    z.string().max(20),
    z.object({ address: evmAddress.transform((a) => a.toLowerCase()), decimals: z.number().int().min(0).max(36) }),
  ),
});

/** A new list, as the page sends it. Addresses, chains and tokens can't change later (save a new list instead). */
export const newListInput = z.object({
  name,
  addresses: z.array(evmAddress).min(1).max(MAX_LIST_WALLETS),
  chains: z.array(z.string().max(20)).min(1).max(20),
  tokens: z.record(z.string().max(20), z.array(evmAddress).max(MAX_LIST_TOKENS)).default({}),
  /** Names, symbols and decimals of the tokens (shown with results; the balances themselves come from the chain). */
  assets: z.array(listAsset).max(MAX_LIST_TOKENS).default([]),
  schedule: z.enum(["off", "daily", "weekly"]).default("off"),
  alerts: z.boolean().default(false),
});
export type NewListInput = z.infer<typeof newListInput>;

/** What can change on a saved list. */
export const listUpdate = z
  .object({
    name: name.optional(),
    schedule: z.enum(["off", "daily", "weekly"]).optional(),
    alerts: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "empty");
export type ListUpdate = z.infer<typeof listUpdate>;

/** Checksummed, de-duplicated (first one wins), in the order given. */
export function cleanAddresses(addresses: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of addresses) {
    const key = a.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(getAddress(key));
  }
  return out;
}

/**
 * One chain of a saved result. Rows are sparse: index (in the list's address order) → [native, ...tokens] as raw
 * integer strings, kept only when something is above zero or a cell couldn't be read (null); every other read
 * address held nothing. `unread` lists addresses whose row couldn't be read at all.
 */
export interface SnapshotChain {
  block: string | null;
  /** Token contracts (lower case) in the order of each row's token cells. */
  tokens: string[];
  prices: Record<string, number> | null;
  rows: Record<string, (string | null)[]>;
  unread: number[];
}

export interface Snapshot {
  wallets: number;
  chains: Record<string, SnapshotChain>;
}

/** Builds one chain's snapshot from scan rows (`index` maps lower-case address → list position). Pure. */
export function snapshotChain(
  index: Map<string, number>,
  rows: { address: string; native: string | null; tokens: (string | null)[] }[],
  tokens: string[],
  block: string | null,
  prices: Record<string, number> | null,
): SnapshotChain {
  const out: SnapshotChain = { block, tokens: tokens.map((t) => t.toLowerCase()), prices, rows: {}, unread: [] };
  const read = new Set<number>();
  for (const row of rows) {
    const i = index.get(row.address.toLowerCase());
    if (i === undefined) continue;
    read.add(i);
    const cells = [row.native, ...row.tokens];
    if (cells.some((c) => c === null || (c !== "0" && c !== ""))) out.rows[String(i)] = cells;
  }
  for (let i = 0; i < index.size; i++) if (!read.has(i)) out.unread.push(i);
  return out;
}

export interface Change {
  /** Position in the list. */
  index: number;
  chain: string;
  /** "native" or a lower-case token contract. */
  asset: string;
  before: string;
  after: string;
}

export interface ChangeSummary {
  /** Wallets with any change (on any chain). */
  wallets: number;
  /** Balances that went up / down. */
  up: number;
  down: number;
  /** Wallets that held something before and nothing now, and the reverse. */
  emptied: number;
  funded: number;
  /** Cells that couldn't be compared (unread in either scan). */
  unknown: number;
}

const MAX_CHANGES = 2_000;

function cellsOf(chain: SnapshotChain, unread: Set<number>, i: number): (string | null)[] | null {
  if (unread.has(i)) return null;
  return chain.rows[String(i)] ?? new Array(chain.tokens.length + 1).fill("0");
}

/**
 * What changed between two scans of the same list: balance changes per wallet, chain and asset (at most 2,000
 * listed, all counted), and a summary. Only chains and tokens in both scans are compared. Pure.
 */
export function compareSnapshots(before: Snapshot, after: Snapshot): { changes: Change[]; summary: ChangeSummary } {
  const changes: Change[] = [];
  const summary: ChangeSummary = { wallets: 0, up: 0, down: 0, emptied: 0, funded: 0, unknown: 0 };
  const changed = new Set<number>();
  const heldBefore = new Set<number>();
  const heldAfter = new Set<number>();
  const compared = new Set<number>();
  for (const [chain, b] of Object.entries(before.chains)) {
    const a = after.chains[chain];
    if (!a) continue;
    const assets = ["native", ...a.tokens.filter((t) => b.tokens.includes(t))];
    const bUnread = new Set(b.unread);
    const aUnread = new Set(a.unread);
    const indexes = new Set<number>([
      ...Object.keys(b.rows).map(Number),
      ...Object.keys(a.rows).map(Number),
      ...b.unread,
      ...a.unread,
    ]);
    for (const i of indexes) {
      if (i >= after.wallets) continue;
      const bc = cellsOf(b, bUnread, i);
      const ac = cellsOf(a, aUnread, i);
      if (!bc || !ac) {
        summary.unknown += 1;
        continue;
      }
      compared.add(i);
      for (const asset of assets) {
        const bi = asset === "native" ? 0 : b.tokens.indexOf(asset) + 1;
        const ai = asset === "native" ? 0 : a.tokens.indexOf(asset) + 1;
        const bv = bc[bi];
        const av = ac[ai];
        if (bv === null || bv === undefined || av === null || av === undefined) {
          summary.unknown += 1;
          continue;
        }
        const x = BigInt(bv || "0");
        const y = BigInt(av || "0");
        if (x > 0n) heldBefore.add(i);
        if (y > 0n) heldAfter.add(i);
        if (x === y) continue;
        changed.add(i);
        if (y > x) summary.up += 1;
        else summary.down += 1;
        if (changes.length < MAX_CHANGES)
          changes.push({ index: i, chain, asset, before: x.toString(), after: y.toString() });
      }
    }
  }
  summary.wallets = changed.size;
  for (const i of compared) {
    if (heldBefore.has(i) && !heldAfter.has(i)) summary.emptied += 1;
    if (!heldBefore.has(i) && heldAfter.has(i)) summary.funded += 1;
  }
  return { changes, summary };
}
