import { type Dec, type DecError, ZERO, add, cmp, dec, div, mul, parseDec, round, sub } from "@/lib/math/decimal";

/**
 * Vesting calculator (X-06): when the tokens of a vesting schedule unlock. Exact decimal maths, in the browser.
 *
 * The model matches CRYPY's Token Lock (CrypyLock._unlocked): an optional part unlocks at the start, nothing more
 * until the cliff ends, then the rest unlocks either in a straight line until the end (the lock's gradual mode,
 * second by second) or in equal monthly steps. A cliff as long as the whole schedule is a plain time lock: everything
 * at the end.
 */
export type Release = "linear" | "monthly";
export interface VestingInput {
  amount: string;
  /** yyyy-mm-dd (UTC). */
  start: string;
  /** Whole months, 0 or more. */
  cliffMonths: string;
  /** Whole months from the start until everything is unlocked. */
  totalMonths: string;
  /** % unlocked at the start (optional). */
  atStart: string;
  release: Release;
}
export type VestingError = DecError | "date" | "whole" | "total-range" | "cliff-range" | "over-100";
export type VestingField = "amount" | "start" | "cliffMonths" | "totalMonths" | "atStart";

export interface VestingRow {
  /** Months after the start. */
  month: number;
  /** yyyy-mm-dd (UTC). */
  date: string;
  /** Unlocked during this month (for month 0: at the start). */
  released: Dec;
  /** Unlocked in total by this date. */
  total: Dec;
  /** Total as a % of the amount. */
  percent: Dec;
}

export interface Vesting {
  amount: Dec;
  atStart: Dec;
  /** yyyy-mm-dd of the cliff's end and of the last unlock. */
  cliffEnd: string;
  end: string;
  /** Unlocked each month after the cliff (monthly steps), or per month on average (straight line). */
  perMonth: Dec | null;
  rows: VestingRow[];
  startMs: number;
  cliffEndMs: number;
  endMs: number;
  cliffMonths: number;
  totalMonths: number;
}
export type VestingResult =
  { ok: true; value: Vesting } | { ok: false; errors: Partial<Record<VestingField, VestingError>> };

export const MAX_MONTHS = 600;
const HUNDRED = dec(100);
const PLACES = 18;

/** `months` calendar months after a UTC date, keeping the day (or the month's last day when it has fewer). */
export function addMonths(startMs: number, months: number): number {
  const d = new Date(startMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay));
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function whole(text: string, min: number, max: number): number | VestingError {
  const t = text.trim();
  if (!t) return "empty";
  if (!/^\d+$/.test(t)) return "whole";
  const n = Number(t);
  return n < min || n > max ? "total-range" : n;
}

export function vestingCalc(input: VestingInput): VestingResult {
  const errors: Partial<Record<VestingField, VestingError>> = {};
  const amount = parseDec(input.amount);
  if (!amount.ok) errors.amount = amount.error;
  const startMs = /^\d{4}-\d{2}-\d{2}$/.test(input.start) ? Date.parse(`${input.start}T00:00:00Z`) : NaN;
  if (!Number.isFinite(startMs)) errors.start = "date";
  const total = whole(input.totalMonths, 1, MAX_MONTHS);
  if (typeof total !== "number") errors.totalMonths = total;
  const cliffRaw = input.cliffMonths.trim() ? whole(input.cliffMonths, 0, MAX_MONTHS) : 0;
  if (typeof cliffRaw !== "number") errors.cliffMonths = cliffRaw === "total-range" ? "cliff-range" : cliffRaw;
  else if (typeof total === "number" && cliffRaw > total) errors.cliffMonths = "cliff-range";
  let atStart = ZERO;
  if (input.atStart.trim()) {
    const p = parseDec(input.atStart);
    if (!p.ok) errors.atStart = p.error;
    else if (cmp(p.value, HUNDRED) > 0) errors.atStart = "over-100";
    else atStart = p.value;
  }
  if (Object.keys(errors).length > 0 || !amount.ok || typeof total !== "number" || typeof cliffRaw !== "number")
    return { ok: false, errors };

  const cliff = cliffRaw;
  const value = amount.value;
  const first = round(div(mul(value, atStart), HUNDRED, PLACES), PLACES);
  const rest = sub(value, first);
  const steps = total - cliff;
  /** Unlocked in total at the end of month `m` (month boundaries: the straight line and the steps agree there). */
  const totalAt = (m: number): Dec => {
    if (m >= total) return value;
    if (m < cliff || steps === 0) return first;
    return add(first, round(div(mul(rest, dec(m - cliff)), dec(steps), PLACES), PLACES));
  };
  const rows: VestingRow[] = [];
  let previous = ZERO;
  for (let m = 0; m <= total; m++) {
    const sum = totalAt(m);
    rows.push({
      month: m,
      date: day(addMonths(startMs, m)),
      released: sub(sum, previous),
      total: sum,
      percent: cmp(value, ZERO) > 0 ? round(div(mul(sum, HUNDRED), value, 6), 4) : ZERO,
    });
    previous = sum;
  }
  return {
    ok: true,
    value: {
      amount: value,
      atStart: first,
      cliffEnd: day(addMonths(startMs, cliff)),
      end: day(addMonths(startMs, total)),
      perMonth: steps > 0 ? round(div(rest, dec(steps), PLACES), PLACES) : null,
      rows,
      startMs,
      cliffEndMs: addMonths(startMs, cliff),
      endMs: addMonths(startMs, total),
      cliffMonths: cliff,
      totalMonths: total,
    },
  };
}

/** Unlocked on a given day (UTC midnight, ms): the straight line counts every second, the steps whole months. */
export function unlockedOn(v: Vesting, release: Release, atMs: number): Dec {
  if (atMs < v.startMs) return ZERO;
  if (atMs >= v.endMs) return v.amount;
  if (atMs < v.cliffEndMs) return v.atStart;
  const rest = sub(v.amount, v.atStart);
  if (release === "linear") {
    const done = dec(Math.floor((atMs - v.cliffEndMs) / 1000));
    const span = dec(Math.floor((v.endMs - v.cliffEndMs) / 1000));
    return add(v.atStart, round(div(mul(rest, done), span, PLACES), PLACES));
  }
  // Monthly steps: the last month boundary reached.
  let m = v.cliffMonths;
  while (m < v.totalMonths && addMonths(v.startMs, m + 1) <= atMs) m++;
  return v.rows[m]!.total;
}
