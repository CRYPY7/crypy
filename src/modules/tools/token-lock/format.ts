import { formatAmount } from "@/lib/format/amount";

/** Shared display helpers for the lock pages (browser and server). Dates are UTC, like the form's dates. */

export function lockDate(seconds: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(seconds * 1000));
}

/** `part` of `whole` as a locale percentage (at most 2 decimals); "" when the whole is unknown. */
export function sharePercent(part: bigint, whole: bigint, locale: string): string {
  if (whole <= 0n) return "";
  const basisPoints = Number((part * 1_000_000n) / whole) / 1_000_000;
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(basisPoints);
}

export function percentScale(locale: string) {
  const f = new Intl.NumberFormat(locale, { style: "percent" });
  return { full: f.format(1), none: f.format(0) };
}

export function tokenAmount(raw: string, decimals: number, locale: string): string {
  return formatAmount(raw, decimals, locale, 4);
}

/** Native coin amount (18 decimals) with at most 6 decimals. */
export function coinAmount(wei: string | bigint, locale: string): string {
  return formatAmount(String(wei), 18, locale, 6);
}

/** Midnight UTC of today, in seconds (server pages pass it to the form so its default dates are stable). */
export function todayUtc(): number {
  return Math.floor(Date.now() / 86_400_000) * 86_400;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Replaces {name} placeholders. Same as shared/ui's `fill`, which lives in a client module and so can't be called from
 * server components.
 */
export function fillText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
