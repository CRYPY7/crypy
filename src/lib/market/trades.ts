/**
 * Token Market (M5.5 Stage 1): trades and candles worked out from the token movements of one pool.
 *
 * Every ERC-20 transfer into or out of a pool (the token and its paired token) is grouped by transaction. Per
 * transaction the pool's net change decides what happened: the token left and the paired token arrived = a buy; the
 * reverse = a sell; both arrived = liquidity added; both left = liquidity removed; anything else (fee collection,
 * donations, a skim) is not a trade. The price is the paired-token amount per token. Pure and browser-safe.
 */

/** One transfer into or out of the pool, as the history gives it (lower-case addresses, raw amounts). */
export interface PoolFlow {
  /** Unique per transfer (transaction hash + log position). */
  id: string;
  hash: string;
  block: number;
  /** Unix seconds. */
  time: number;
  /** "base" = the token on the page, "quote" = the paired token. */
  asset: "base" | "quote";
  /** true when the pool received it. */
  incoming: boolean;
  /** The other side of the transfer (who sent it to the pool or received it from the pool). */
  party: string;
  value: bigint;
}

export type TradeSide = "buy" | "sell";

export interface Trade {
  hash: string;
  block: number;
  time: number;
  side: TradeSide;
  /** Raw amounts, decimal strings. */
  base: string;
  quote: string;
  /** Paired-token amount per whole token. */
  price: number;
  /** Who received the token (buy) or sent it (sell): often the wallet, sometimes a router or aggregator. */
  party: string;
}

export interface LiquidityChange {
  hash: string;
  block: number;
  time: number;
  kind: "add" | "remove";
  base: string;
  quote: string;
  party: string;
}

export interface Candle {
  /** Start of the period, Unix seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Paired-token volume (whole units). */
  volume: number;
  trades: number;
}

/** Whole units of a raw amount as a float (display maths only; raw amounts stay exact as strings). */
export function units(raw: bigint, decimals: number): number {
  if (raw === 0n) return 0;
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const fraction = Number(abs % scale) / Number(scale);
  const value = Number(whole) + fraction;
  return negative ? -value : value;
}

/**
 * Groups flows by transaction and classifies each. Flows at or before `cutoffBlock` are dropped: when a history was
 * cut short, that block may be only partly read, so its transactions could look one-sided.
 */
export function readFlows(
  flows: readonly PoolFlow[],
  decimals: { base: number; quote: number },
  cutoffBlock = -1,
): { trades: Trade[]; liquidity: LiquidityChange[] } {
  interface Tx {
    hash: string;
    block: number;
    time: number;
    base: bigint;
    quote: bigint;
    /** Largest base movement's party in each direction. */
    baseOut: { party: string; value: bigint } | null;
    baseIn: { party: string; value: bigint } | null;
    anyParty: string;
  }
  const seen = new Set<string>();
  const txs = new Map<string, Tx>();
  for (const f of flows) {
    if (f.block <= cutoffBlock || seen.has(f.id) || f.value <= 0n) continue;
    seen.add(f.id);
    let tx = txs.get(f.hash);
    if (!tx) {
      tx = {
        hash: f.hash,
        block: f.block,
        time: f.time,
        base: 0n,
        quote: 0n,
        baseOut: null,
        baseIn: null,
        anyParty: f.party,
      };
      txs.set(f.hash, tx);
    }
    const signed = f.incoming ? f.value : -f.value;
    if (f.asset === "base") {
      tx.base += signed;
      const slot = f.incoming ? "baseIn" : "baseOut";
      if (!tx[slot] || tx[slot]!.value < f.value) tx[slot] = { party: f.party, value: f.value };
    } else tx.quote += signed;
  }
  const trades: Trade[] = [];
  const liquidity: LiquidityChange[] = [];
  for (const tx of txs.values()) {
    const { base, quote } = tx;
    if (base < 0n && quote > 0n) {
      trades.push(trade(tx, "buy", -base, quote, tx.baseOut?.party ?? tx.anyParty, decimals));
    } else if (base > 0n && quote < 0n) {
      trades.push(trade(tx, "sell", base, -quote, tx.baseIn?.party ?? tx.anyParty, decimals));
    } else if (base > 0n && quote > 0n) {
      liquidity.push({ ...pick(tx), kind: "add", base: base.toString(), quote: quote.toString(), party: tx.anyParty });
    } else if (base < 0n && quote < 0n) {
      liquidity.push({
        ...pick(tx),
        kind: "remove",
        base: (-base).toString(),
        quote: (-quote).toString(),
        party: tx.anyParty,
      });
    }
  }
  const order = (a: { block: number; hash: string }, b: { block: number; hash: string }) =>
    b.block - a.block || (a.hash < b.hash ? -1 : 1);
  return { trades: trades.sort(order), liquidity: liquidity.sort(order) };
}

function pick(tx: { hash: string; block: number; time: number }) {
  return { hash: tx.hash, block: tx.block, time: tx.time };
}

function trade(
  tx: { hash: string; block: number; time: number },
  side: TradeSide,
  base: bigint,
  quote: bigint,
  party: string,
  decimals: { base: number; quote: number },
): Trade {
  const b = units(base, decimals.base);
  return {
    ...pick(tx),
    side,
    base: base.toString(),
    quote: quote.toString(),
    price: b > 0 ? units(quote, decimals.quote) / b : 0,
    party,
  };
}

/** Candle periods offered on the chart, in seconds. */
export const TIMEFRAMES = { "1m": 60, "5m": 300, "15m": 900, "1h": 3_600, "4h": 14_400, "1d": 86_400 } as const;
export type Timeframe = keyof typeof TIMEFRAMES;
export const isTimeframe = (value: string): value is Timeframe => value in TIMEFRAMES;

/**
 * OHLCV candles from trades (any order). Periods without trades are left out (the chart draws the gap); each candle
 * opens at the previous close, so a single-trade period still shows the move.
 */
export function buildCandles(trades: readonly Trade[], seconds: number, quoteDecimals: number): Candle[] {
  const sorted = [...trades].filter((t) => t.price > 0).sort((a, b) => a.time - b.time || a.block - b.block);
  const candles: Candle[] = [];
  let current: Candle | null = null;
  let lastClose: number | null = null;
  for (const t of sorted) {
    const start = Math.floor(t.time / seconds) * seconds;
    if (!current || current.time !== start) {
      if (current) candles.push(current);
      const open: number = lastClose ?? t.price;
      current = {
        time: start,
        open,
        high: Math.max(open, t.price),
        low: Math.min(open, t.price),
        close: t.price,
        volume: 0,
        trades: 0,
      };
    }
    current.high = Math.max(current.high, t.price);
    current.low = Math.min(current.low, t.price);
    current.close = t.price;
    current.volume += units(BigInt(t.quote), quoteDecimals);
    current.trades += 1;
    lastClose = t.price;
  }
  if (current) candles.push(current);
  return candles;
}

export interface MarketStats {
  /** Last trade price (paired token per token); null without trades. */
  last: number | null;
  /** Price change over the period as a fraction, when trades reach back that far. */
  change: number | null;
  /** Paired-token volume over the period. */
  volume: number;
  buys: number;
  sells: number;
  /** Seconds covered by the trades read (from the oldest to now). */
  covered: number;
}

/** Figures over the last `period` seconds (e.g. 24 h), from trades sorted newest first. */
export function statsFor(
  trades: readonly Trade[],
  period: number,
  now: number,
  quoteDecimals: number,
  /** The history reaches back at least this far (older trades simply didn't exist). */
  complete: boolean,
): MarketStats {
  const from = now - period;
  const inPeriod = trades.filter((t) => t.time >= from);
  const oldest = trades.length ? Math.min(...trades.map((t) => t.time)) : now;
  const before = trades.filter((t) => t.time < from).sort((a, b) => b.time - a.time)[0];
  const last = trades.length ? [...trades].sort((a, b) => b.time - a.time || b.block - a.block)[0]!.price : null;
  // Change needs a price from before the period: the last trade before it, or the first in it when nothing older exists.
  const reference = before?.price ?? (complete ? [...inPeriod].sort((a, b) => a.time - b.time)[0]?.price : undefined);
  return {
    last,
    change: last !== null && reference ? last / reference - 1 : null,
    volume: inPeriod.reduce((sum, t) => sum + units(BigInt(t.quote), quoteDecimals), 0),
    buys: inPeriod.filter((t) => t.side === "buy").length,
    sells: inPeriod.filter((t) => t.side === "sell").length,
    covered: Math.max(0, now - oldest),
  };
}
