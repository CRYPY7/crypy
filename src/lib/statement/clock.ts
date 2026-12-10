/**
 * When each movement happened, in the reader's own time zone. The period itself stays whole UTC days (the same for
 * everyone, so two people can compare a statement); only the times shown next to the movements follow the reader.
 * Pure: the zone is passed in.
 */
import type { StatementView } from "./view";

export const browserZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

type Period = Pick<StatementView, "from" | "coveredTo" | "cut" | "rows">;

/** The moments of the opening and the closing balance, in Unix seconds. */
export function edgeTimes(view: Period): { opening: number; closing: number } {
  const last = view.cut ? view.rows.at(-1)?.time : null;
  return {
    opening: Date.parse(`${view.from}T00:00:00Z`) / 1000,
    closing: last ?? Date.parse(`${view.coveredTo}T23:59:59Z`) / 1000,
  };
}

export interface Clock {
  /** "Nov 18, 2026" and "3:42:10 PM". */
  date: (time: number) => string;
  time: (time: number) => string;
  /** "Nov 18, 2026, 3:42:10 PM" */
  full: (time: number) => string;
  /** "2026-11-18 15:42:10", for files. */
  stamp: (time: number) => string;
  /** "UTC+5"; both offsets when the clocks changed during the period: "UTC-5 / UTC-4". */
  zone: string;
  /** The offset at one moment. */
  zoneAt: (time: number) => string;
}

/** Some languages put a narrow no-break space before AM/PM, which the PDF's font doesn't have. */
const plain = (text: string) => text.replace(/[  ]/g, " ");

export function statementClock(view: Period, locale: string, timeZone: string): Clock {
  const date = new Intl.DateTimeFormat(locale, { timeZone, day: "numeric", month: "short", year: "numeric" });
  const time = new Intl.DateTimeFormat(locale, { timeZone, timeStyle: "medium" });
  const full = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: "medium", timeStyle: "medium" });
  // Swedish writes dates and times the ISO way: 2026-11-18 15:42:10.
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" });
  const offset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" });
  const zoneAt = (t: number) =>
    (offset.formatToParts(t * 1000).find((p) => p.type === "timeZoneName")?.value ?? "GMT")
      .replace("GMT", "UTC")
      .replace(/\+0$/, "");
  return {
    date: (t) => plain(date.format(t * 1000)),
    time: (t) => plain(time.format(t * 1000)),
    full: (t) => plain(full.format(t * 1000)),
    stamp: (t) => plain(stamp.format(t * 1000)),
    zone: [...new Set(sampled(view).map(zoneAt))].join(" / "),
    zoneAt,
  };
}

/** One moment a day, enough to notice the clocks changing. */
function sampled(view: Period): number[] {
  const { opening, closing } = edgeTimes(view);
  const times = [closing];
  for (let t = opening; t < closing; t += 86_400) times.push(t);
  return times.sort((a, b) => a - b);
}

export interface MonthTotal {
  /** "2026-11" */
  month: string;
  in: bigint;
  out: bigint;
  fees: bigint;
  /** Balance at the end of the month, or of the period. */
  closing: string;
}

/** Totals per UTC month. Empty for a period inside one month, and when a movement's time is unknown. */
export function monthTotals(view: Pick<StatementView, "rows" | "chart" | "hiddenRows">): MonthTotal[] {
  const months = new Map<string, MonthTotal>();
  for (const { day, balance } of view.chart) {
    const month = day.slice(0, 7);
    const m = months.get(month);
    if (m) m.closing = balance;
    else months.set(month, { month, in: 0n, out: 0n, fees: 0n, closing: balance });
  }
  if (months.size < 2 || view.hiddenRows > 0) return [];
  for (const r of view.rows) {
    const m = r.time === null ? undefined : months.get(new Date(r.time * 1000).toISOString().slice(0, 7));
    if (!m) return [];
    m.in += BigInt(r.in);
    m.out += BigInt(r.out);
    m.fees += BigInt(r.fee ?? "0");
  }
  return [...months.values()];
}

/** A link that fills in the form with this statement's details. After "#", so the address never reaches a server log. */
export function statementLink(
  page: string,
  view: Pick<StatementView, "chain" | "wallet" | "token" | "from" | "to">,
): string {
  const details = new URLSearchParams({
    chain: view.chain,
    wallet: view.wallet,
    ...(view.token ? { token: view.token.address } : { token: "native" }),
    from: view.from,
    to: view.to,
  });
  return `${page}#${details}`;
}
