/**
 * The Portfolio's 24-hour change: prices now and about 24 hours ago (on-chain DEX pools, /api/v1/portfolio/changes)
 * applied to what is held now. It is a price change of today's holdings, not profit: coins moved in or out during
 * the day aren't part of it. Pure and unit-tested.
 */
import type { CombinedHolding, WalletOverview } from "./combine";
import { groupOf } from "./combine";

/** At most this many tokens per network are asked (the largest by value); the network's own coin always is. */
export const PORTFOLIO_CHANGE_TOKENS = 15;

export interface Quote {
  usd: number | null;
  usd24h: number | null;
}

/** Quotes by network, then by lower-case token address or "native". */
export type ChainQuotes = Record<string, Record<string, Quote>>;

/** Fraction moved in 24 hours (0.05 = +5 %), or null when either price is missing. */
export function quoteChange(q: Quote | undefined): number | null {
  if (!q || q.usd === null || q.usd24h === null || q.usd24h <= 0 || q.usd <= 0) return null;
  return q.usd / q.usd24h - 1;
}

/** The tokens to ask per network: the largest priced, non-spam ones across the wallets (lower-case). */
export function changeTokens(wallets: readonly WalletOverview[]): Record<string, string[]> {
  const value = new Map<string, Map<string, number>>();
  for (const w of wallets)
    for (const c of w.chains ?? [])
      for (const h of c.visible) {
        if (h.kind !== "token" || !h.address || h.spam || !h.valueUsd) continue;
        const chain = value.get(c.chain) ?? new Map<string, number>();
        const key = h.address.toLowerCase();
        chain.set(key, (chain.get(key) ?? 0) + h.valueUsd);
        value.set(c.chain, chain);
      }
  const chains = new Set(wallets.flatMap((w) => (w.chains ?? []).map((c) => c.chain)));
  return Object.fromEntries(
    [...chains].map((chain) => [
      chain,
      [...(value.get(chain) ?? new Map<string, number>())]
        .sort((a, b) => b[1] - a[1])
        .slice(0, PORTFOLIO_CHANGE_TOKENS)
        .map(([a]) => a)
        .sort(),
    ]),
  );
}

export interface DayChange {
  /** Change of each combined holding (CombinedHolding.key), value-weighted across networks. */
  byKey: Map<string, number>;
  /** Total change of the priced holdings that have both prices, in USD. */
  usd: number;
  percent: number | null;
  /** Share of the priced value that has both prices (0–1). */
  covered: number;
}

/** Applies the quotes to today's holdings: what they were worth 24 hours ago at those prices. */
export function dayChange(wallets: readonly WalletOverview[], quotes: ChainQuotes): DayChange | null {
  const groups = new Map<string, { now: number; then: number }>();
  let total = 0;
  let nowSum = 0;
  let thenSum = 0;
  for (const w of wallets)
    for (const c of w.chains ?? [])
      for (const h of c.visible) {
        if (!h.valueUsd || h.valueUsd <= 0) continue;
        total += h.valueUsd;
        const key = h.kind === "native" ? "native" : (h.address ?? "").toLowerCase();
        const change = quoteChange(quotes[c.chain]?.[key]);
        if (change === null) continue;
        const then = h.valueUsd / (1 + change);
        nowSum += h.valueUsd;
        thenSum += then;
        const g = groupOf(h);
        const entry = groups.get(g.key) ?? { now: 0, then: 0 };
        entry.now += h.valueUsd;
        entry.then += then;
        groups.set(g.key, entry);
      }
  if (nowSum === 0 || total === 0) return null;
  return {
    byKey: new Map([...groups].map(([k, v]) => [k, v.then > 0 ? v.now / v.then - 1 : 0])),
    usd: nowSum - thenSum,
    percent: thenSum > 0 ? nowSum / thenSum - 1 : null,
    covered: nowSum / total,
  };
}

/** Holdings under this value, or without a price, go in the collapsed "Small and unpriced" group. */
export const SMALL_USD = 1;

export type HoldingSort = "value" | "change" | "amount" | "name";

/** Splits holdings into the main table (sorted) and the small-and-unpriced group (by name). */
export function arrangeHoldings(
  holdings: readonly CombinedHolding[],
  sort: HoldingSort,
  descending: boolean,
  changes: ReadonlyMap<string, number> | null,
): { main: CombinedHolding[]; small: CombinedHolding[] } {
  const main = holdings.filter((h) => h.valueUsd !== null && h.valueUsd >= SMALL_USD);
  const small = holdings
    .filter((h) => h.valueUsd === null || h.valueUsd < SMALL_USD)
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  const key = (h: CombinedHolding): number | string => {
    if (sort === "name") return h.symbol.toLowerCase();
    if (sort === "amount") return h.amount;
    if (sort === "change") return changes?.get(h.key) ?? Number.NEGATIVE_INFINITY;
    return h.valueUsd ?? 0;
  };
  main.sort((a, b) => {
    // Without a 24-hour price a holding always goes last, whichever the direction.
    if (sort === "change") {
      const known = Number(changes?.has(b.key) ?? false) - Number(changes?.has(a.key) ?? false);
      if (known !== 0) return known;
    }
    const x = key(a);
    const y = key(b);
    const order = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
    return (descending ? -order : order) || a.symbol.localeCompare(b.symbol);
  });
  return { main, small };
}
