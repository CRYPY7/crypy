import type { HolderRow } from "./replay";

/**
 * Holder Snapshot filters and the airdrop helper (task 8b). Pure; unit-tested.
 */
export interface RowFilters {
  /** Contracts (by account type) and the token's own or known contracts. */
  contracts: boolean;
  /** Liquidity pools and lock contracts. */
  pools: boolean;
  burn: boolean;
}

export function keepRow(r: HolderRow, hide: RowFilters): boolean {
  if (hide.burn && r.label === "burn") return false;
  if (hide.pools && (r.label === "pool" || r.label === "locker")) return false;
  if (hide.contracts && (r.type === "contract" || r.label === "token" || r.label === "known")) return false;
  return true;
}

/** A decimal amount typed by a person ("100", "0.5") as a raw amount, or null when it isn't one. */
export function parseAmount(text: string, decimals: number): bigint | null {
  const value = text.trim();
  if (value === "") return 0n;
  const match = /^(\d{1,30})(?:\.(\d{1,36}))?$/.exec(value);
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > decimals && /[1-9]/.test(fraction.slice(decimals))) return null;
  return (
    BigInt(match[1]!) * 10n ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0")
  );
}

/**
 * Who an airdrop would go to: holders with at least `min` (raw), optionally leaving out everything that isn't a
 * person's wallet (contracts, pools, lock contracts, burn addresses, exchange wallets, the token, known contracts).
 */
export function airdropList(
  rows: readonly HolderRow[],
  options: { min: bigint; people: boolean },
): { rows: HolderRow[]; total: bigint } {
  const chosen = rows.filter(
    (r) => BigInt(r.balance) >= options.min && (!options.people || (r.type !== "contract" && !r.label)),
  );
  return { rows: chosen, total: chosen.reduce((sum, r) => sum + BigInt(r.balance), 0n) };
}
