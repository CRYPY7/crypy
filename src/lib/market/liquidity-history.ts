/**
 * Liquidity add/remove history (F-115): a summary of the liquidity changes the Market tab already read for one pool,
 * and a warning when much of the pool's paired side was removed lately. Pure and browser-safe.
 *
 * Share removed (estimate, heuristic): paired-token amount removed in the window ÷ the paired side before those
 * changes, approximated as reserve now + removed − added. Trades also move the reserve, so this is a guide, not a
 * measurement.
 */
import type { LiquidityChange } from "./trades";

export const WINDOW_SECONDS = 7 * 86_400;
/** Shares of the paired side removed in the window that trigger a warning. */
export const LARGE_REMOVAL = 0.5;
export const NOTABLE_REMOVAL = 0.2;

export interface LiquidityHistory {
  adds: number;
  removes: number;
  /** Unix seconds; null when none in the history read. */
  lastAdd: number | null;
  lastRemove: number | null;
  /** Paired-token amounts (raw) added and removed in the last 7 days. */
  added: string;
  removed: string;
  /** removed ÷ paired side before the window's changes (0–1); null without a reserve reading or with nothing before. */
  removedShare: number | null;
  warning: "large-removal" | "removal" | null;
  /** The history read reaches back the whole 7 days (else: since `coveredFrom`). */
  windowCovered: boolean;
  coveredFrom: number | null;
}

export function liquidityHistory(
  changes: readonly LiquidityChange[],
  quoteReserve: bigint | null,
  now: number,
  coverage: { complete: boolean; firstTime: number | null },
): LiquidityHistory {
  const since = now - WINDOW_SECONDS;
  let added = 0n;
  let removed = 0n;
  let lastAdd: number | null = null;
  let lastRemove: number | null = null;
  for (const c of changes) {
    if (c.kind === "add") lastAdd = Math.max(lastAdd ?? 0, c.time);
    else lastRemove = Math.max(lastRemove ?? 0, c.time);
    if (c.time < since) continue;
    const quote = BigInt(c.quote);
    if (c.kind === "add") added += quote;
    else removed += quote;
  }
  let removedShare: number | null = null;
  if (quoteReserve !== null && removed > 0n) {
    const before = quoteReserve + removed - added;
    if (before > 0n) removedShare = Math.min(1, Number((removed * 10_000n) / before) / 10_000);
  }
  const warning =
    removedShare === null
      ? null
      : removedShare >= LARGE_REMOVAL
        ? "large-removal"
        : removedShare >= NOTABLE_REMOVAL
          ? "removal"
          : null;
  const windowCovered = coverage.complete || (coverage.firstTime !== null && coverage.firstTime <= since);
  return {
    adds: changes.filter((c) => c.kind === "add").length,
    removes: changes.filter((c) => c.kind === "remove").length,
    lastAdd,
    lastRemove,
    added: added.toString(),
    removed: removed.toString(),
    removedShare,
    warning,
    windowCovered,
    coveredFrom: coverage.firstTime,
  };
}
