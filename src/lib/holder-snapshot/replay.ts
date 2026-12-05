/**
 * Holder snapshot (Revenue Phase A, owner decision 2026-12-04): every holder of an ERC-20 token at one block, worked
 * out by replaying the token's Transfer history up to that block, then checked against the token's own balanceOf.
 * Pure and browser-safe: the server feeds it transfers; the page uses the row and summary helpers.
 */

export const ZERO = "0x0000000000000000000000000000000000000000";

/** One transfer as the history gives it: lower-case addresses, the exact raw amount. */
export interface RawTransfer {
  from: string;
  to: string;
  value: bigint;
}

/** Adds transfers to running balances. Mints come from the zero address, burns go to it; neither is a holder. */
export function applyTransfers(balances: Map<string, bigint>, transfers: readonly RawTransfer[]): void {
  for (const t of transfers) {
    if (t.value === 0n) continue;
    if (t.from !== ZERO) balances.set(t.from, (balances.get(t.from) ?? 0n) - t.value);
    if (t.to !== ZERO) balances.set(t.to, (balances.get(t.to) ?? 0n) + t.value);
  }
}

export type HolderType = "wallet" | "delegated" | "contract";

/** Why an address stands out in a holder list (shown next to it; lists for airdrops often leave these out). */
export type HolderLabel = "burn" | "pool" | "locker" | "token" | "exchange" | "known";

export interface HolderRow {
  rank: number;
  address: string;
  /** Raw balance as a decimal string. */
  balance: string;
  /** Share of the total supply at the block (0–1); null when the supply couldn't be read. */
  share: number | null;
  /** null when not checked (only the largest holders are). */
  type: HolderType | null;
  label: HolderLabel | null;
  /** Name for labelled addresses (exchange, locker, known contract). */
  labelName: string | null;
  /** The balance came from the token's own balanceOf because it differed from the transfer history. */
  corrected: boolean;
}

/** Holders with a positive balance, largest first (ties by address so the order is stable). */
export function rankHolders(balances: Map<string, bigint>): { address: string; balance: bigint }[] {
  return [...balances]
    .filter(([, b]) => b > 0n)
    .map(([address, balance]) => ({ address, balance }))
    .sort((a, b) => (a.balance === b.balance ? (a.address < b.address ? -1 : 1) : a.balance > b.balance ? -1 : 1));
}

/** Share of `part` in `total` as a fraction, exact enough for display (6 significant digits). */
export function shareOf(part: bigint, total: bigint | null): number | null {
  if (total === null || total <= 0n) return null;
  return Number((part * 1_000_000_000n) / total) / 1_000_000_000;
}

export interface SnapshotSummary {
  holders: number;
  /** Sum of all holders' balances (raw). */
  held: string;
  totalSupply: string | null;
  /** Shares of the supply held by the 10 and 50 largest holders. */
  top10: number | null;
  top50: number | null;
  /** Holders whose balance didn't follow the transfer history (rebasing or reflection tokens). */
  corrected: number;
  /** Balances checked against balanceOf at the block (the largest holders first). */
  verified: number;
}

export function summarize(
  rows: readonly { balance: string; corrected: boolean }[],
  totalSupply: bigint | null,
  verified: number,
): SnapshotSummary {
  const sum = (n: number) => rows.slice(0, n).reduce((acc, r) => acc + BigInt(r.balance), 0n);
  const held = sum(rows.length);
  return {
    holders: rows.length,
    held: held.toString(),
    totalSupply: totalSupply === null ? null : totalSupply.toString(),
    top10: shareOf(sum(10), totalSupply),
    top50: shareOf(sum(50), totalSupply),
    corrected: rows.filter((r) => r.corrected).length,
    verified,
  };
}

/** Credits to unlock the full list without Pro: 1 per 100 holders (owner decision 2026-12-04), at least 1. */
export const HOLDERS_PER_CREDIT = 100;
export function unlockCredits(holders: number): number {
  return Math.max(1, Math.ceil(holders / HOLDERS_PER_CREDIT));
}

/** Holders everyone sees before unlocking. */
export const PREVIEW_ROWS = 50;
