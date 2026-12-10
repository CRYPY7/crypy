/** How a statement is worded and rounded, shared by the page and the PDF so both always say the same. Pure. */
import { formatAmount } from "@/lib/format/amount";
import { decimalSeparator, numberFormat } from "@/lib/format/intl";
import { utcDay } from "@/lib/prices/days";
import type { StatementView, StatementViewRow } from "./view";

/** One number of decimals for every amount of a statement, so the columns line up: fewer for large amounts. */
export function amountDigits(
  view: Pick<StatementView, "token" | "decimals" | "opening" | "closing" | "totalIn" | "totalOut">,
): number {
  if (!view.token) return Math.min(6, view.decimals);
  const largest = [view.opening, view.closing, view.totalIn, view.totalOut].reduce((max, v) => {
    const n = v === null ? 0n : BigInt(v);
    return n > max ? n : max;
  }, 0n);
  const unit = 10n ** BigInt(view.decimals);
  return Math.min(view.decimals, largest >= 100n * unit ? 2 : largest >= unit ? 4 : 8);
}

/** "1,250.00": always `digits` decimals. An amount too small to show is "<0.01", never zero. */
export function fixedAmount(raw: string, decimals: number, locale: string, digits: number): string {
  const text = formatAmount(raw, decimals, locale, digits);
  const value = BigInt(raw);
  const point = decimalSeparator(locale);
  if (digits === 0) return text;
  const small = value !== 0n && (value < 0n ? -value : value) * 2n * 10n ** BigInt(digits) < 10n ** BigInt(decimals);
  if (small) return `${value < 0n ? ">-" : "<"}${numberFormat(locale).format(0)}${point}${"0".repeat(digits - 1)}1`;
  const [whole, fraction = ""] = text.split(point);
  return `${whole}${point}${fraction.padEnd(digits, "0")}`;
}

/** An exact amount with a plain point, for files: "1250.5". */
export function exactAmount(raw: string, decimals: number): string {
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals ? digits.slice(digits.length - decimals).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export const rowDay = (row: Pick<StatementViewRow, "time">): string | null =>
  row.time === null ? null : utcDay(row.time * 1000);

/** "Nov 1", or "Nov 1, 2025" for a period that touches two calendar years. */
export const shortDate = (view: Pick<StatementView, "from" | "to">) => (day: string, locale: string) =>
  dateText(day, locale, view.from.slice(0, 4) === view.to.slice(0, 4) ? "short" : "medium");

/** A total with its sign; nothing has no sign: "+10.00", "−5.00", "0.00". */
export const signed = (sign: "+" | "−", raw: string, text: string) => (raw === "0" ? text : `${sign}${text}`);

export function dateText(day: string, locale: string, style: "short" | "medium" | "long" = "long"): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    ...(style === "short" ? {} : { year: "numeric" }),
  }).format(Date.parse(`${day}T00:00:00Z`));
}

export function periodText(from: string, to: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatRange(Date.parse(`${from}T00:00:00Z`), Date.parse(`${to}T00:00:00Z`));
}

export function fileName(view: Pick<StatementView, "symbol" | "chain" | "from" | "to">): string {
  const symbol = view.symbol.replace(/[^A-Za-z0-9]+/g, "") || "token";
  return `crypy-statement-${symbol}-${view.chain}-${view.from}-to-${view.to}`.toLowerCase();
}

/** The steps of the balance line, as day index and raw balance, with the axis top. */
export function chartScale(chart: readonly { balance: string }[], decimals: number) {
  const values = chart.map((p) => Number(p.balance) / 10 ** decimals);
  const max = Math.max(0, ...values);
  if (max <= 0) return { values, top: 1, ticks: [0] };
  const step = niceStep(max / 2);
  const top = Math.ceil(max / step) * step;
  return { values, top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const n = raw / power;
  return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * power;
}
