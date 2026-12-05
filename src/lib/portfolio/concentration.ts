/**
 * Portfolio concentration (F-099): when one holding is most of a portfolio's priced value. Pure and browser-safe.
 * Information only (a share and what it means), never advice. A holding that is neither a chain's own coin nor on
 * CRYPY's checked list of well-known tokens gets a warning tone, since its identity and liquidity are unchecked.
 */
import type { CombinedHolding, PortfolioSummary } from "./combine";

/** One holding at least this share of the priced total is shown. */
export const CONCENTRATION_SHARE = 0.5;
/** Small portfolios aren't flagged (one token is normal there). */
export const CONCENTRATION_MIN_USD = 100;

export interface Concentration {
  holding: CombinedHolding;
  /** 0–1 of the priced total. */
  share: number;
  /** "warning": a token CRYPY doesn't know; "note": a chain's coin or a well-known token. */
  level: "warning" | "note";
}

/** Combined holdings keyed "native:…" or "asset:…" are a chain's coin or a checked well-known token. */
export const isKnownHolding = (h: Pick<CombinedHolding, "key">) =>
  h.key.startsWith("native:") || h.key.startsWith("asset:");

export function concentration(summary: Pick<PortfolioSummary, "holdings">): Concentration | null {
  const priced = summary.holdings.filter((h) => h.valueUsd !== null && h.valueUsd > 0);
  const total = priced.reduce((sum, h) => sum + h.valueUsd!, 0);
  if (total < CONCENTRATION_MIN_USD) return null;
  const top = priced.reduce((a, b) => (b.valueUsd! > a.valueUsd! ? b : a));
  const share = top.valueUsd! / total;
  if (share < CONCENTRATION_SHARE) return null;
  return { holding: top, share, level: isKnownHolding(top) ? "note" : "warning" };
}
