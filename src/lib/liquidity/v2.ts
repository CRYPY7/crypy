/**
 * Add liquidity to a Uniswap v2-style pool (TC-3, built 2026-12-07): the amounts, minimums, starting price and pool
 * share shown before the person signs. Pure, BigInt only, browser-safe; unit-tested (tests/unit/add-liquidity.test.ts).
 *
 * The router (UniswapV2Router02 and its forks) adds at the pool's current ratio: for an existing pool the other side is
 * quote(amount, reserveA, reserveB), and the transaction fails if either side would end up below its minimum. A new
 * pool takes both amounts as given: they set the starting price.
 */

/** Uniswap v2 burns this many LP units on a pool's first deposit. */
export const MINIMUM_LIQUIDITY = 1000n;
/** Slippage the page suggests for an existing pool (0.5%), in basis points. */
export const DEFAULT_SLIPPAGE_BPS = 50;
/** Highest slippage the page accepts (5%). */
export const MAX_SLIPPAGE_BPS = 500;
/** How long the signed transaction stays valid (the router refuses it after this). */
export const DEADLINE_SECONDS = 20 * 60;

/** Router.quote: the other side at the pool's ratio (rounded down, as the router does). */
export function quote(amountA: bigint, reserveA: bigint, reserveB: bigint): bigint {
  if (amountA <= 0n || reserveA <= 0n || reserveB <= 0n) return 0n;
  return (amountA * reserveB) / reserveA;
}

/** The least the router may use of a side: the amount less the slippage. */
export function minAmount(amount: bigint, slippageBps: number): bigint {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > MAX_SLIPPAGE_BPS)
    throw new Error("liquidity: bad slippage");
  return (amount * BigInt(10_000 - slippageBps)) / 10_000n;
}

/** Integer square root (floor), for the first deposit's LP amount. */
export function sqrt(value: bigint): bigint {
  if (value < 0n) throw new Error("liquidity: negative");
  if (value < 2n) return value;
  let x = value;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + value / x) / 2n;
  }
  return x;
}

export interface PoolNow {
  /** Reserves in the order (token, pair coin), raw units. */
  tokenReserve: bigint;
  pairReserve: bigint;
  /** LP token supply, raw units. */
  totalSupply: bigint;
}

/** A pool with both reserves above zero; an empty or missing pool is "new": the deposit sets the price. */
export function isNewPool(pool: PoolNow | null): boolean {
  return !pool || pool.tokenReserve === 0n || pool.pairReserve === 0n;
}

export interface Deposit {
  /** What the router will take, raw units (an existing pool may use less of one side). */
  token: bigint;
  pair: bigint;
  /** The least of each side the transaction may use (slippage), raw units. */
  tokenMin: bigint;
  pairMin: bigint;
  /** LP tokens the person gets, raw units (before any token tax). */
  liquidity: bigint;
  /** Their share of the pool afterwards, in parts per million. */
  sharePpm: number;
}

/**
 * The deposit for the amounts typed. In an existing pool the router keeps the pool's ratio, so the side that would be
 * too large is cut down (exactly as UniswapV2Router02._addLiquidity does). Null when nothing can be added.
 */
export function deposit(
  pool: PoolNow | null,
  tokenDesired: bigint,
  pairDesired: bigint,
  slippageBps: number,
): Deposit | null {
  if (tokenDesired <= 0n || pairDesired <= 0n) return null;
  if (isNewPool(pool)) {
    const root = sqrt(tokenDesired * pairDesired);
    // An empty pool that still has LP supply (all liquidity removed) mints by ratio, never by sqrt; the router then
    // needs the same amounts, so only the first-deposit case is worked out here.
    if (pool && pool.totalSupply > 0n) return null;
    if (root <= MINIMUM_LIQUIDITY) return null;
    return {
      token: tokenDesired,
      pair: pairDesired,
      // A new pool takes the amounts as given: the minimums are the amounts themselves.
      tokenMin: tokenDesired,
      pairMin: pairDesired,
      liquidity: root - MINIMUM_LIQUIDITY,
      sharePpm: Number(((root - MINIMUM_LIQUIDITY) * 1_000_000n) / root),
    };
  }
  const p = pool!;
  let token = tokenDesired;
  let pair = quote(tokenDesired, p.tokenReserve, p.pairReserve);
  if (pair > pairDesired) {
    pair = pairDesired;
    token = quote(pairDesired, p.pairReserve, p.tokenReserve);
  }
  if (token <= 0n || pair <= 0n) return null;
  const liquidity = min((token * p.totalSupply) / p.tokenReserve, (pair * p.totalSupply) / p.pairReserve);
  if (liquidity <= 0n) return null;
  return {
    token,
    pair,
    tokenMin: minAmount(token, slippageBps),
    pairMin: minAmount(pair, slippageBps),
    liquidity,
    sharePpm: Number((liquidity * 1_000_000n) / (p.totalSupply + liquidity)),
  };
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Price of one whole token in the pair coin, as a decimal string with up to `digits` significant digits (never a float
 * computed from raw amounts: tokens with 18 decimals and big supplies would lose precision).
 */
export function unitPrice(
  tokenAmount: bigint,
  tokenDecimals: number,
  pairAmount: bigint,
  pairDecimals: number,
  digits = 6,
): string | null {
  if (tokenAmount <= 0n || pairAmount <= 0n) return null;
  // price = pair / 10^pd ÷ (token / 10^td) = pair · 10^td / (token · 10^pd), kept as a scaled integer.
  const SCALE = 36;
  const scaled = (pairAmount * 10n ** BigInt(tokenDecimals + SCALE)) / (tokenAmount * 10n ** BigInt(pairDecimals));
  if (scaled === 0n) return "0";
  return significant(scaled, SCALE, digits);
}

/** `value / 10^scale` written with `digits` significant digits, no exponent. */
export function significant(value: bigint, scale: number, digits: number): string {
  const text = value.toString();
  const keep = text.length > digits ? text.slice(0, digits) + "0".repeat(text.length - digits) : text;
  const padded = keep.padStart(scale + 1, "0");
  const whole = padded.slice(0, padded.length - scale).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(padded.length - scale).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Whole-unit amount (raw / 10^decimals) as a JS number, for USD estimates only (never for what is signed). */
export function approxUnits(raw: bigint, decimals: number): number {
  return Number(significant(raw, decimals, 15));
}

/**
 * Parses what the person typed into raw units; null when it isn't a plain positive amount. Both "." and "," are read
 * as the decimal mark, since many languages write "1,5": the last mark is the decimal one when both appear ("1,000.5",
 * "1.000,5"), a mark used more than once groups thousands ("1,000,000"), and one mark followed by exactly three digits
 * is read as grouping only when it is the locale's grouping mark (`group`: "," for English, null where the locale
 * groups with spaces, as Russian does).
 */
export function parseUnits(text: string, decimals: number, group: "," | "." | null = ","): bigint | null {
  const clean = text.replace(/[\s_']/g, ""); // \s covers no-break and narrow spaces (French, Russian grouping)
  if (!/^[\d.,]+$/.test(clean) || !/\d/.test(clean)) return null;
  const marks = clean.match(/[.,]/g) ?? [];
  let normal: string;
  if (marks.length === 0) normal = clean;
  else {
    const last = clean.search(/[.,][^.,]*$/);
    const lastMark = clean[last]!;
    const lastCount = marks.filter((m) => m === lastMark).length;
    const otherMarks = marks.length - lastCount;
    let decimalAt: number | null;
    if (otherMarks > 0) decimalAt = lastCount === 1 ? last : null;
    else if (lastCount > 1)
      decimalAt = -1; // only grouping
    else decimalAt = lastMark === group && clean.length - last - 1 === 3 && last > 0 ? -1 : last;
    if (decimalAt === null) return null;
    if (decimalAt === -1) {
      // Grouping only: groups of exactly three digits after the first.
      if (!/^\d{1,3}([.,]\d{3})+$/.test(clean)) return null;
      normal = clean.replace(/[.,]/g, "");
    } else {
      const whole = clean.slice(0, decimalAt);
      if (whole && /[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
      normal = whole.replace(/[.,]/g, "") + "." + clean.slice(decimalAt + 1);
    }
  }
  if (!/^\d*(\.\d+)?$/.test(normal) || normal === "" || normal === ".") return null;
  const [whole = "0", fraction = ""] = normal.split(".");
  if (fraction.length > decimals) return null;
  const raw = BigInt((whole || "0") + fraction.padEnd(decimals, "0"));
  return raw > 0n && raw < 2n ** 112n ? raw : null;
}

/** The locale's thousands mark when it is "," or "." (null for spaces, which parseUnits always ignores). */
export function groupMark(locale: string): "," | "." | null {
  const part = new Intl.NumberFormat(locale).formatToParts(1_000_000).find((p) => p.type === "group");
  return part?.value === "." || part?.value === "," ? part.value : null;
}

/** The locale's decimal mark, "." or ",". */
export function decimalMark(locale: string): "," | "." {
  const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal");
  return part?.value === "," ? "," : ".";
}

/** A share of a balance (percent buttons: 25, 50, 75, 100). */
export function percentOf(balance: bigint, percent: number): bigint {
  if (!Number.isInteger(percent) || percent <= 0 || percent > 100) return 0n;
  return (balance * BigInt(percent)) / 100n;
}

/**
 * The coin left for the network fee when "Max" is used on the network's coin: keeps `reserve` back (or nothing when
 * the balance is below it).
 */
export function maxSpendable(balance: bigint, reserve: bigint): bigint {
  return balance > reserve ? balance - reserve : 0n;
}

export interface Withdrawal {
  /** What the pool pays out for the LP tokens, raw units (before any token tax). */
  token: bigint;
  pair: bigint;
  /** The least of each side the transaction may pay (slippage), raw units. */
  tokenMin: bigint;
  pairMin: bigint;
  /** The part of the pool these LP tokens are, in parts per million. */
  sharePpm: number;
}

/**
 * What removing `liquidity` LP tokens pays out (UniswapV2Pair.burn: each side's reserve × liquidity ÷ supply, rounded
 * down). Null when nothing can be removed: no supply, more than the supply, or a side that rounds to zero (the pool
 * refuses that with INSUFFICIENT_LIQUIDITY_BURNED). The exchange's protocol fee may mint a little LP first, so the real
 * payout can be a hair lower; the slippage minimums cover that.
 */
export function withdrawal(pool: PoolNow | null, liquidity: bigint, slippageBps: number): Withdrawal | null {
  if (!pool || liquidity <= 0n || pool.totalSupply <= 0n || liquidity > pool.totalSupply) return null;
  const token = (liquidity * pool.tokenReserve) / pool.totalSupply;
  const pair = (liquidity * pool.pairReserve) / pool.totalSupply;
  if (token <= 0n || pair <= 0n) return null;
  return {
    token,
    pair,
    tokenMin: minAmount(token, slippageBps),
    pairMin: minAmount(pair, slippageBps),
    sharePpm: Number((liquidity * 1_000_000n) / pool.totalSupply),
  };
}
