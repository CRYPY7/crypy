import { cleanLabel } from "./input";

/**
 * Manual portfolio entries (F-090): balances the visitor types in themselves, such as an exchange account. Kept only in
 * this browser under their own key (never mixed into the on-chain wallets list or its account sync), always shown as
 * "entered by you", with a value only when the visitor gives one: CRYPY doesn't look up or check these numbers.
 */
export const MANUAL_KEY = "crypy.portfolio.manual";
export const MAX_MANUAL_ENTRIES = 30;
const MAX_SYMBOL = 12;

export interface ManualEntry {
  id: string;
  /** Where it is held, e.g. an exchange name. */
  place: string;
  symbol: string;
  /** Decimal text as typed (digits and one dot), e.g. "0.5". */
  amount: string;
  /** Value in USD the visitor entered, or null. */
  valueUsd: number | null;
  updatedAt: number;
}

export type ManualError = "place" | "symbol" | "amount" | "value" | "full" | "secret";

const AMOUNT = /^\d{1,18}(\.\d{1,18})?$/;

export function cleanSymbol(raw: string): string {
  return cleanLabel(raw).replace(/\s+/g, "").slice(0, MAX_SYMBOL).toUpperCase();
}

/** Checks a new entry; amounts and values accept a comma as the decimal mark. */
export function checkManualEntry(
  input: { place: string; symbol: string; amount: string; value: string },
  count: number,
): { ok: true; entry: Omit<ManualEntry, "id" | "updatedAt"> } | { ok: false; error: ManualError } {
  if (count >= MAX_MANUAL_ENTRIES) return { ok: false, error: "full" };
  // Never keep anything that looks like a private key or a recovery phrase (CRYPY never asks for them).
  for (const text of [input.place, input.symbol]) {
    if (/[0-9a-fA-F]{60,}/.test(text) || text.trim().split(/\s+/).length >= 12) return { ok: false, error: "secret" };
  }
  const place = cleanLabel(input.place);
  if (!place) return { ok: false, error: "place" };
  const symbol = cleanSymbol(input.symbol);
  if (!symbol) return { ok: false, error: "symbol" };
  const amount = input.amount.trim().replace(",", ".");
  if (!AMOUNT.test(amount)) return { ok: false, error: "amount" };
  const valueText = input.value.trim().replace(",", ".");
  let valueUsd: number | null = null;
  if (valueText) {
    if (!/^\d{1,15}(\.\d{1,2})?$/.test(valueText)) return { ok: false, error: "value" };
    valueUsd = Number(valueText);
  }
  return { ok: true, entry: { place, symbol, amount, valueUsd } };
}

export function parseManualEntries(text: string | null): ManualEntry[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as { v?: unknown; entries?: unknown };
    if (raw.v !== 1 || !Array.isArray(raw.entries)) return [];
    const out: ManualEntry[] = [];
    for (const e of raw.entries as Record<string, unknown>[]) {
      if (!e || typeof e.id !== "string" || !/^[\w-]{1,40}$/.test(e.id)) continue;
      const checked = checkManualEntry(
        {
          place: typeof e.place === "string" ? e.place : "",
          symbol: typeof e.symbol === "string" ? e.symbol : "",
          amount: typeof e.amount === "string" ? e.amount : "",
          value: typeof e.valueUsd === "number" && Number.isFinite(e.valueUsd) ? e.valueUsd.toFixed(2) : "",
        },
        out.length,
      );
      if (!checked.ok) continue;
      out.push({
        id: e.id,
        ...checked.entry,
        updatedAt: typeof e.updatedAt === "number" && Number.isFinite(e.updatedAt) ? e.updatedAt : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeManualEntries(entries: ManualEntry[]): string {
  return JSON.stringify({ v: 1, entries });
}

/** Sum of the values the visitor entered, and how many entries have no value. */
export function manualTotal(entries: ManualEntry[]): { totalUsd: number; withoutValue: number } {
  return {
    totalUsd: entries.reduce((sum, e) => sum + (e.valueUsd ?? 0), 0),
    withoutValue: entries.filter((e) => e.valueUsd === null).length,
  };
}
