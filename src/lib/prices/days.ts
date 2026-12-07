/**
 * UTC days for the daily price history (Phase 3 foundation A) and the features built on it. Pure and browser-safe.
 * A day is "yyyy-mm-dd" in UTC; a day's price is its closing price (the last block before the next midnight).
 */
const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** A well-formed day that exists on the calendar (2026-02-30 is not one). */
export function isDay(value: string): boolean {
  return DAY.test(value) && utcDay(Date.parse(`${value}T00:00:00Z`)) === value;
}

/** Unix seconds of the midnight that ends `day` (the start of the next day). */
export function dayEnd(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) / 1000 + 86_400;
}

/** A day is closed once its last block is behind us: only closed days get a closing price. */
export function isClosed(day: string, now = Date.now()): boolean {
  return dayEnd(day) * 1000 <= now;
}

/** The `count` closed days before today, oldest first (yesterday last). */
export function lastClosedDays(count: number, now = Date.now()): string[] {
  const today = Date.parse(`${utcDay(now)}T00:00:00Z`);
  return Array.from({ length: Math.max(0, count) }, (_, i) => utcDay(today - (count - i) * DAY_MS));
}

/** Every day from `from` to `to`, both included, oldest first (empty when `to` is before `from`). */
export function daysBetween(from: string, to: string): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const out: string[] = [];
  for (let t = start; t <= end; t += DAY_MS) out.push(utcDay(t));
  return out;
}
