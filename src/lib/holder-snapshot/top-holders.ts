import type { HolderLabel, HolderRow } from "./replay";

/**
 * Top holders on the token page (F-065): the largest holders from a Holder Snapshot, and how concentrated the rest
 * is. Pools, burn addresses and lock contracts are left out of the concentration figure: their tokens can't be sold
 * by one person at will.
 */
export const TOP_HOLDERS_SHOWN = 20;
export const CONCENTRATION_COUNT = 10;
const NOT_COUNTED: ReadonlySet<HolderLabel> = new Set(["pool", "burn", "locker"]);

export function countsForConcentration(row: Pick<HolderRow, "label">): boolean {
  return !row.label || !NOT_COUNTED.has(row.label);
}

export interface Concentration {
  /** Share of the supply held by the `count` largest holders that count (0–1); null when shares are unknown. */
  share: number | null;
  /** How many holders went into it (fewer than 10 when the token has few holders). */
  holders: number;
  /** Rows skipped on the way (pools, burns, lockers among the largest). */
  skipped: number;
}

/** The share held by the `count` largest holders, skipping pools, burn addresses and lock contracts. */
export function concentration(
  rows: readonly Pick<HolderRow, "label" | "share">[],
  count = CONCENTRATION_COUNT,
): Concentration {
  let share = 0;
  let holders = 0;
  let skipped = 0;
  for (const row of rows) {
    if (holders >= count) break;
    if (!countsForConcentration(row)) {
      skipped++;
      continue;
    }
    if (row.share === null) return { share: null, holders, skipped };
    share += row.share;
    holders++;
  }
  return { share: Math.min(1, share), holders, skipped };
}

/**
 * Whale list (F-127): unlabelled holders with at least this share of the supply. Exchanges, pools, locks, burn
 * addresses, the token itself and known contracts are labelled, so they are never counted as whales; a big address
 * nobody named stays "unknown", never named.
 */
export const WHALE_SHARE = 0.01;

export function isWhale(row: Pick<HolderRow, "label" | "share" | "type">): boolean {
  return !row.label && row.type !== "contract" && row.share !== null && row.share >= WHALE_SHARE;
}

/** Whales among the rows and the share of the supply they hold together. */
export function whales(rows: readonly Pick<HolderRow, "label" | "share" | "type">[]): {
  count: number;
  share: number;
} {
  const list = rows.filter(isWhale);
  return {
    count: list.length,
    share: Math.min(
      1,
      list.reduce((sum, r) => sum + (r.share ?? 0), 0),
    ),
  };
}
