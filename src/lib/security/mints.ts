/**
 * New tokens minted (F-064). Pure: the adapter supplies mints (Transfer events from the zero address); this decides
 * which came after launch and which are recent. Amounts are BigInt strings in the token's smallest unit.
 */

export interface Mint {
  block: number;
  /** Unix seconds; null when unknown. */
  time: number | null;
  /** Lower-case recipient. */
  to: string;
  amount: string;
  tx: string;
}

export interface MintHistory {
  chain: string;
  address: string;
  checkedAt: number;
  /** Newest first. */
  mints: Mint[];
  /**
   * full: every mint (Alchemy, one page); more: more than one page exists, only the newest are listed;
   * recent: no Alchemy, only the last `recentBlocks` blocks were searched.
   */
  coverage: "full" | "more" | "recent";
  recentBlocks?: number;
}

/** A mint more than this long after the first one counts as "after launch". */
export const LAUNCH_WINDOW_S = 86_400;
export const RECENT_MINT_DAYS = 30;

export interface MintSummary {
  /** The first mint's time, when the whole history was read. */
  launchTime: number | null;
  afterLaunch: Mint[];
  afterLaunchTotal: bigint;
  recent: Mint[];
  recentTotal: bigint;
}

export function summarizeMints(history: Pick<MintHistory, "mints" | "coverage">, nowSeconds: number): MintSummary {
  const sum = (list: Mint[]) => list.reduce((s, m) => s + BigInt(m.amount), 0n);
  // The launch is known only when the oldest mint is in the list.
  const first = history.coverage === "full" ? history.mints.at(-1) : undefined;
  const launchTime = first?.time ?? null;
  const afterLaunch =
    first === undefined
      ? []
      : history.mints.filter((m) =>
          launchTime !== null && m.time !== null ? m.time - launchTime > LAUNCH_WINDOW_S : m.block > first.block,
        );
  const recent = history.mints.filter(
    (m) =>
      m.time !== null &&
      nowSeconds - m.time <= RECENT_MINT_DAYS * 86_400 &&
      // The launch itself (first mints) isn't a "new" mint.
      (first === undefined || launchTime === null || m.time - launchTime > LAUNCH_WINDOW_S),
  );
  return { launchTime, afterLaunch, afterLaunchTotal: sum(afterLaunch), recent, recentTotal: sum(recent) };
}

/** Share (0–1) of `supply` that `amount` is; null when the supply is zero or unknown. */
export function shareOfSupply(amount: bigint, supply: string | null): number | null {
  if (!supply || !/^\d+$/.test(supply)) return null;
  const s = BigInt(supply);
  if (s === 0n) return null;
  return Number((amount * 1_000_000n) / s) / 1_000_000;
}

/** Watchlist: the supply grew since the last reading (null when either reading is missing or malformed). */
export function supplyIncrease(before: string | undefined, after: string): bigint | null {
  if (!before || !/^\d+$/.test(before) || !/^\d+$/.test(after)) return null;
  const diff = BigInt(after) - BigInt(before);
  return diff > 0n ? diff : null;
}
