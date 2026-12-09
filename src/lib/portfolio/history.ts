/**
 * Portfolio history (F-095): the value of the saved wallets at the close of past days. Pure and browser-safe: the
 * server reads balances at each day's last block and the day's prices (foundation A); this file picks the days, values
 * them, and adds wallets and networks together. Values are USD at each day's own closing prices.
 */
import { lastClosedDays } from "@/lib/prices/days";

export type HistoryRange = "7d" | "30d" | "1y";
export const HISTORY_RANGES: readonly HistoryRange[] = ["7d", "30d", "1y"];
/** Days each range covers (the plan limit `portfolioHistoryDays` decides which ranges a plan may open). */
export const RANGE_DAYS: Record<HistoryRange, number> = { "7d": 7, "30d": 30, "1y": 365 };
/** Most tokens valued per wallet and network (held now plus moved during the period). */
export const MAX_HISTORY_TOKENS = 60;

/** The days shown for a range: every day for 7 and 30 days, every 7th day for a year (53 points), oldest first. */
export function historyDays(range: HistoryRange, now = Date.now()): string[] {
  const days = lastClosedDays(RANGE_DAYS[range], now);
  if (range !== "1y") return days;
  // Yesterday is always included; then every 7th day back.
  return days.filter((_, i) => (days.length - 1 - i) % 7 === 0);
}

export interface HistoryPoint {
  day: string;
  /** Value of the priced holdings at the day's close; null while that day's prices are still being worked out. */
  usd: number | null;
  /** Holdings that day without a reliable price (left out of the value). */
  unpriced: number;
  /**
   * Value moved in (+) or out (−) that day: the change in amounts held since the day before, at that day's prices.
   * A big jump that is mostly flow is a deposit or withdrawal, not profit. Absent when the day before is unknown.
   */
  flowUsd?: number | null;
}

/** A day counts as a deposit or withdrawal when the moved value is at least this share of the day before's value. */
export const FLOW_SHARE = 0.2;
export const FLOW_MIN_USD = 10;

/**
 * Value moved that day: (amount held − amount held the day before) × that day's price, over priced tokens. Price
 * changes aren't flow: only changes in amounts count.
 */
export function dayFlow(
  before: ReadonlyMap<string, bigint>,
  after: ReadonlyMap<string, bigint>,
  decimals: (token: string) => number | null,
  prices: ReadonlyMap<string, { usd: number | null }> | undefined,
): number | null {
  if (!prices) return null;
  let flow = 0;
  for (const token of new Set([...before.keys(), ...after.keys()])) {
    const price = prices.get(token)?.usd ?? null;
    const d = decimals(token);
    if (price === null || d === null) continue;
    const was = before.get(token) ?? 0n;
    const now = after.get(token) ?? 0n;
    if (now === was) continue;
    flow += now > was ? valueOf(now - was, d, price) : -valueOf(was - now, d, price);
  }
  return flow;
}

/** Whether a point's jump is mostly money moved in or out (a "Deposit" / "Withdrawal" mark on the chart). */
export function flowKind(point: HistoryPoint, previousUsd: number | null): "deposit" | "withdrawal" | null {
  const flow = point.flowUsd;
  if (flow === undefined || flow === null || Math.abs(flow) < FLOW_MIN_USD) return null;
  if (previousUsd !== null && previousUsd > 0 && Math.abs(flow) < previousUsd * FLOW_SHARE) return null;
  return flow > 0 ? "deposit" : "withdrawal";
}

export interface TokenPart {
  /** Lower-case address, or "native". */
  token: string;
  usd: number;
}

export interface ChainHistory {
  chain: string;
  points: HistoryPoint[];
  /** The largest parts at the last point (at most 8). */
  parts: TokenPart[];
  /** Some tokens moved during the period may be missing (the transfer list was cut off). */
  partial: boolean;
}

/** USD value of a raw amount at a price per whole token. */
export function valueOf(raw: bigint, decimals: number, usd: number): number {
  if (raw <= 0n || !Number.isFinite(usd) || usd <= 0) return 0;
  const scale = 10n ** BigInt(Math.max(0, decimals - 8));
  const whole = Number(raw / scale) / 10 ** Math.min(decimals, 8);
  return whole * usd;
}

/**
 * Value one day: balances (raw, by token) × that day's prices. Tokens without a price count as unpriced; a day whose
 * prices aren't ready yet (`prices` undefined) has no value.
 */
export function valueDay(
  balances: ReadonlyMap<string, bigint>,
  decimals: (token: string) => number | null,
  prices: ReadonlyMap<string, { usd: number | null }> | undefined,
): { usd: number | null; unpriced: number; parts: TokenPart[] } {
  if (!prices) return { usd: null, unpriced: 0, parts: [] };
  let usd = 0;
  let unpriced = 0;
  const parts: TokenPart[] = [];
  for (const [token, raw] of balances) {
    if (raw <= 0n) continue;
    const price = prices.get(token)?.usd ?? null;
    const d = decimals(token);
    if (price === null || d === null) {
      unpriced++;
      continue;
    }
    const value = valueOf(raw, d, price);
    usd += value;
    parts.push({ token, usd: value });
  }
  parts.sort((a, b) => b.usd - a.usd);
  return { usd, unpriced, parts };
}

/**
 * Adds several wallets' and networks' series by day. A day is only complete when every series has a value for it;
 * otherwise it is null (shown as "still being worked out"), never a partial total that would look like a drop.
 */
export function sumSeries(series: readonly HistoryPoint[][]): HistoryPoint[] {
  const days = [...new Set(series.flatMap((s) => s.map((p) => p.day)))].sort();
  return days.map((day) => {
    let usd: number | null = 0;
    let unpriced = 0;
    let flowUsd: number | null = 0;
    for (const s of series) {
      const p = s.find((x) => x.day === day);
      if (!p || p.usd === null) usd = null;
      else if (usd !== null) usd += p.usd;
      unpriced += p?.unpriced ?? 0;
      if (p?.flowUsd === undefined || p.flowUsd === null) flowUsd = null;
      else if (flowUsd !== null) flowUsd += p.flowUsd;
    }
    return { day, usd, unpriced, flowUsd };
  });
}

/** Value moved in or out between the first and last known days (the flows of the days after the first). */
export function netFlow(points: readonly HistoryPoint[]): number {
  const known = points.filter((p) => p.usd !== null);
  return known.slice(1).reduce((sum, p) => sum + (p.flowUsd ?? 0), 0);
}

/** Change from the first to the last known value (null when either is missing or the start is zero). */
export function change(points: readonly HistoryPoint[]): { usd: number; percent: number | null } | null {
  const known = points.filter((p) => p.usd !== null);
  const first = known[0]?.usd;
  const last = known[known.length - 1]?.usd;
  if (first === undefined || last === undefined || first === null || last === null || known.length < 2) return null;
  return { usd: last - first, percent: first > 0 ? (last - first) / first : null };
}

/** Part sizes, newest first: a week shows at once, then the rest in a few larger parts. */
export const FIRST_PART = 7;
const PART_SIZES = [14, 32];

/** The parts after the first week, newest first. */
export function laterParts(totalDays: number): { offset: number; count: number }[] {
  const out: { offset: number; count: number }[] = [];
  let offset = FIRST_PART;
  let i = 0;
  while (offset < totalDays) {
    const count = Math.min(PART_SIZES[Math.min(i, PART_SIZES.length - 1)]!, totalDays - offset);
    out.push({ offset, count });
    offset += count;
    i++;
  }
  return out;
}

/** Rounds a chart's top value up to 1, 2 or 5 × a power of ten. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((m) => m * power >= value)!;
  return step * power;
}
