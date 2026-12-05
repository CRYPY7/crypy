import type { LiquidityHistory } from "./liquidity-history";
import type { Candle, LiquidityChange, MarketStats, Timeframe, Trade } from "./trades";

/** What GET /api/v1/token/{chain}/{address}/market answers (shared by the server and the Market tab). */
export interface MarketPool {
  address: string;
  dex: string;
  fee: number | null;
  quote: { address: string; symbol: string | null; decimals: number; role: "stable" | "wrapped-native" };
  /** Estimated pool value in USD (twice the paired side); null when the paired token has no price. */
  liquidityUsd: number | null;
}

export interface MarketAnswer {
  token: { address: string; symbol: string | null; name: string | null; decimals: number };
  pools: MarketPool[];
  /** The pool the chart and trades are for (null when the token has no pool CRYPY reads). */
  pool: string | null;
  /** USD per paired token today (1 for stablecoins); null when unknown. */
  quoteUsd: number | null;
  timeframe: Timeframe;
  candles: Candle[];
  trades: Trade[];
  liquidity: LiquidityChange[];
  /** F-115: summary of the chosen pool's liquidity changes and a warning for large recent removals. */
  liquidityHistory?: LiquidityHistory | null;
  stats: MarketStats | null;
  coverage: {
    /** Oldest trade time read (Unix seconds); null without trades. */
    from: number | null;
    /** The pool's whole history was read (else only the most recent part). */
    complete: boolean;
    transfers: number;
    /** History is older than REFRESH_MS because new reads failed or the allowance is used up. */
    stale: boolean;
    readAt: number;
  };
  warnings: ("low-liquidity" | "new-pool" | "one-pool" | "no-pools")[];
}
