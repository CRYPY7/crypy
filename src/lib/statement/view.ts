/**
 * Wallet Statement: what the server sends to the page, and the parts worked out from all rows (chart, main
 * counterparties) before the plan's row limit is applied. Pure and unit-tested; amounts are raw integer strings.
 */
import { utcDay } from "@/lib/prices/days";
import type { StatementResult, StatementRow, StatementRowKind, StatementStatus } from "./compute";

export interface StatementViewRow {
  id: string;
  hash: string;
  block: number;
  time: number | null;
  kind: StatementRowKind;
  who: string | null;
  /** Name of a well-known contract. */
  name: string | null;
  in: string;
  out: string;
  fee: string | null;
  balance: string | null;
  /** Value at that day's closing price; null without a reliable price. */
  usd: number | null;
  /** Moved nothing: very often a fake transfer made to put an address in the history. */
  zero: boolean;
}

export interface StatementParty {
  address: string;
  name: string | null;
  raw: string;
}

export interface StatementView {
  chain: string;
  wallet: string;
  /** Null for the network's own coin. */
  token: { address: string; symbol: string | null; name: string | null } | null;
  symbol: string;
  decimals: number;
  from: string;
  to: string;
  /** The last day really covered, earlier than `to` when the wallet had more movements than the limit. */
  coveredTo: string;
  cut: boolean;
  fromBlock: string;
  toBlock: string;
  status: StatementStatus;
  opening: string | null;
  closing: string | null;
  totalIn: string;
  totalOut: string;
  fees: string;
  feesUnread: number;
  unexplained: string | null;
  /** Balance at the end of each day in the period. */
  chart: { day: string; balance: string }[];
  cameFrom: StatementParty[];
  wentTo: StatementParty[];
  counts: { all: number; received: number; sent: number; fees: number; zero: number };
  /** Oldest first. Only the newest `rows.length` of `counts.all` on a limited plan. */
  rows: StatementViewRow[];
  hiddenRows: number;
  /** Days whose dollar price couldn't be read. */
  daysWithoutPrice: number;
  /** Every row and the downloads (Pro or a single statement). */
  full: boolean;
  createdAt: string;
}

export const isZeroRow = (r: StatementRow) => r.in === 0n && r.out === 0n && r.kind !== "fee" && r.kind !== "failed";

/** The balance at the end of every day, carried over days without a movement. Empty without an opening balance. */
export function dailyBalances(result: StatementResult, days: readonly string[]): { day: string; balance: string }[] {
  if (result.opening === null) return [];
  const byDay = new Map<string, bigint>();
  for (const r of result.rows) if (r.time !== null && r.balance !== null) byDay.set(utcDay(r.time * 1000), r.balance);
  let balance = result.opening;
  return days.map((day) => {
    balance = byDay.get(day) ?? balance;
    return { day, balance: balance.toString() };
  });
}

/** The addresses that moved the most, by total amount. */
export function mainParties(
  rows: readonly StatementRow[],
  side: "in" | "out",
  nameOf: (address: string) => string | null,
  count = 5,
): StatementParty[] {
  const totals = new Map<string, bigint>();
  for (const r of rows)
    if (r.counterparty && r[side] > 0n) totals.set(r.counterparty, (totals.get(r.counterparty) ?? 0n) + r[side]);
  return [...totals]
    .sort((a, b) => (a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : 0))
    .slice(0, count)
    .map(([address, raw]) => ({ address, name: nameOf(address), raw: raw.toString() }));
}

/** A raw amount at a USD price, for display only. */
export function usdValue(raw: bigint, decimals: number, usd: number | null | undefined): number | null {
  if (!usd || raw === 0n) return null;
  const value = (Number(raw) / 10 ** decimals) * usd;
  return Number.isFinite(value) ? value : null;
}

/** The newest `limit` rows that moved something, with the zero-amount rows among them. Order is kept (oldest first). */
export function newestRows(rows: readonly StatementRow[], limit: number): { rows: StatementRow[]; hidden: number } {
  const real = rows.filter((r) => !isZeroRow(r)).length;
  if (real <= limit) return { rows: [...rows], hidden: 0 };
  let left = limit;
  let start = rows.length;
  while (start > 0 && left > 0) if (!isZeroRow(rows[--start]!)) left--;
  return { rows: rows.slice(start), hidden: real - limit };
}

export type StatementStep = "queued" | "blocks" | "balances" | "fees" | "prices";
export const STATEMENT_STEPS = ["blocks", "balances", "fees", "prices"] as const satisfies readonly StatementStep[];

/** Why a statement wasn't made; each has its own message. None of them uses up the day's statement. */
export type StatementProblem =
  "too-large" | "unsupported" | "period" | "no-data" | "not-token" | "budget" | "credit" | "error";

export interface StatementJobAnswer {
  id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  step: StatementStep;
  found: number | null;
  position: number | null;
  problem: StatementProblem | null;
  transactions: number | null;
  view: StatementView | null;
}
