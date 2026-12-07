import { type Dec, ZERO, add, cmp, div, isZero, mul, parseDec, toPlain } from "@/lib/math/decimal";

/**
 * Buy prices from a CSV file (F-102, F-240): an exchange's trade export (Binance, Coinbase, Kraken, OKX, Bybit and the
 * like) or a simple sheet, read in the browser only. Nothing is sent anywhere and nothing is looked up: the prices are
 * the visitor's own. Only trades priced in US dollars or a dollar stablecoin are used; the others are counted apart.
 *
 * Columns are found by their header names, so most exports work as they are. A sheet of its own only needs the
 * columns `asset`, `side` (buy or sell), `amount` and `price` (USD), and may add `fee` (USD) and `date`.
 */
export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 5_000;
export const MAX_IMPORT_ASSETS = 50;

/** Quote currencies treated as US dollars (the file's own prices; the stablecoins are taken at $1). */
const USD_LIKE = new Set(["USD", "USDT", "USDC", "BUSD", "FDUSD", "DAI", "TUSD", "USDP", "USDE", "PYUSD"]);
const QUOTES = [...USD_LIKE, "BTC", "ETH", "BNB", "EUR", "GBP", "TRY", "BRL", "JPY", "AUD", "CAD", "RUB", "INR"].sort(
  (a, b) => b.length - a.length,
);

export interface ImportedTrade {
  asset: string;
  side: "buy" | "sell";
  /** Exact decimal text. */
  amount: string;
  /** USD per coin, exact decimal text. */
  price: string;
  /** Fee in USD, or null when there was none or it was paid in another coin. */
  feeUsd: string | null;
  date: string | null;
}

export type SkipReason = "not-usd" | "unreadable" | "not-trade";
export type ImportError = "empty" | "too-large" | "no-columns" | "secret" | "no-trades";

export interface ImportResult {
  trades: ImportedTrade[];
  skipped: Record<SkipReason, number>;
  /** Fees paid in another coin (e.g. BNB on Binance), not counted. */
  feesLeftOut: number;
  /** More rows than MAX_IMPORT_ROWS: the rest were not read. */
  cut: boolean;
}

export interface AssetSummary {
  asset: string;
  buys: number;
  sells: number;
  bought: string;
  sold: string;
  /** What the buys cost, fees included, USD. */
  cost: string;
  /** Cost ÷ amount bought, USD per coin. */
  averageBuy: string;
  feesUsd: string;
}

/** Splits CSV text into rows (quotes, doubled quotes and new lines inside quotes; `,` `;` or tab). */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  const count = (c: string) => firstLine.split(c).length - 1;
  const sep = [",", ";", "\t"].reduce((best, c) => (count(c) > count(best) ? c : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const norm = (h: string) =>
  h
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z]/g, "");

/** Header names per meaning, most specific first. */
const COLUMNS = {
  asset: ["asset", "coin", "baseasset", "basecurrency", "currency", "token", "cryptocurrency"],
  pair: ["pair", "market", "symbol", "instrument", "tradingpair", "product"],
  side: ["side", "transactiontype", "type", "direction", "buysell", "orderside"],
  // Binance names the coin amount "Executed" and the dollar total "Amount": the first match wins, so it comes first.
  amount: ["executed", "quantitytransacted", "quantity", "qty", "filled", "amount", "size", "vol", "volume", "units"],
  price: [
    "priceusd",
    "spotpriceattransaction",
    "price",
    "averageprice",
    "avgprice",
    "executionprice",
    "filledprice",
    "unitprice",
  ],
  total: ["subtotal", "total", "totalusd", "cost", "value", "amount"],
  fee: ["fee", "fees", "feeusd", "commission", "feesandorspread", "tradingfee"],
  feeAsset: ["feeasset", "feecurrency", "feecoin", "commissionasset"],
  quote: ["quote", "quoteasset", "quotecurrency", "spotpricecurrency", "pricecurrency"],
  date: ["date", "dateutc", "time", "timestamp", "datetime", "createdat", "tradedate"],
} as const;

type Column = keyof typeof COLUMNS;

function findColumns(header: string[]): Partial<Record<Column, number>> {
  const names = header.map(norm);
  const found: Partial<Record<Column, number>> = {};
  const used = new Set<number>();
  for (const key of Object.keys(COLUMNS) as Column[])
    for (const alias of COLUMNS[key]) {
      const at = names.findIndex((n, i) => n === alias && !used.has(i));
      if (at >= 0) {
        found[key] = at;
        used.add(at);
        break;
      }
    }
  return found;
}

/** "1,234.50", "$1 234,5", "0.0010BTC", "-12" → exact decimal text, or null. */
export function cleanNumber(raw: string, commaDecimal: boolean): string | null {
  let s = raw
    .trim()
    .replace(/^[$€£]/, "")
    .replace(/\s/g, "");
  s = s.replace(/[A-Za-z]+$/, "").replace(/^[A-Za-z]+/, "");
  s = s.replace(/^-/, "");
  if (commaDecimal) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const parsed = parseDec(s);
  return parsed.ok ? toPlain(parsed.value) : null;
}

const cleanAsset = (raw: string) =>
  raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.]/g, "")
    .slice(0, 12);

/** Kraken's names: XXBT → BTC, XETH → ETH, ZUSD → USD. */
function krakenName(name: string): string {
  const plain = /^[XZ][A-Z]{3}$/.test(name) ? name.slice(1) : name;
  return plain === "XBT" ? "BTC" : plain;
}

/** "BTCUSDT", "BTC/USDT", "BTC-USD", "XBT/USD", "XXBTZUSD" → base and quote. */
export function splitPair(raw: string): { base: string; quote: string } | null {
  const s = raw.trim().toUpperCase();
  const parts = s.split(/[/\-_:]/).filter(Boolean);
  if (parts.length === 2) return { base: krakenName(cleanAsset(parts[0]!)), quote: krakenName(cleanAsset(parts[1]!)) };
  const joined = cleanAsset(s);
  const kraken = /^(X[A-Z]{3})(Z[A-Z]{3})$/.exec(joined);
  if (kraken) return { base: krakenName(kraken[1]!), quote: krakenName(kraken[2]!) };
  for (const q of QUOTES)
    if (joined.endsWith(q) && joined.length > q.length)
      return { base: krakenName(joined.slice(0, -q.length)), quote: q };
  return null;
}

const usdLike = (quote: string) => USD_LIKE.has(krakenName(quote));

/**
 * Never read a file that holds what looks like a recovery phrase or names a private key (CRYPY never asks for them).
 * Transaction hashes are fine: they are public.
 */
function looksSecret(rows: string[][]): boolean {
  const named = rows
    .slice(0, 10)
    .some((r) => r.some((c) => /privatekey|seedphrase|mnemonic|recoveryphrase|secretkey/.test(norm(c))));
  return named || rows.some((r) => r.some((c) => /^([a-z]+\s+){11,23}[a-z]+$/.test(c.trim())));
}

export function importTrades(text: string): { ok: true; result: ImportResult } | { ok: false; error: ImportError } {
  if (!text.trim()) return { ok: false, error: "empty" };
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: "too-large" };
  const rows = parseCsv(text);
  if (looksSecret(rows)) return { ok: false, error: "secret" };
  // The header is the first of the first rows that names an amount and a price or total.
  const headerAt = rows.slice(0, 10).findIndex((r) => {
    const c = findColumns(r);
    return c.amount !== undefined && (c.price !== undefined || c.total !== undefined);
  });
  if (headerAt < 0) return { ok: false, error: "no-columns" };
  const header = rows[headerAt]!;
  const col = findColumns(header);
  if (col.asset === undefined && col.pair === undefined) return { ok: false, error: "no-columns" };
  const commaDecimal = text.slice(0, 2000).split(/\r?\n/, 1)[0]!.includes(";");
  const body = rows.slice(headerAt + 1);
  const result: ImportResult = {
    trades: [],
    skipped: { "not-usd": 0, unreadable: 0, "not-trade": 0 },
    feesLeftOut: 0,
    cut: body.length > MAX_IMPORT_ROWS,
  };
  const at = (r: string[], key: Column) => (col[key] === undefined ? "" : (r[col[key]!] ?? "").trim());

  for (const r of body.slice(0, MAX_IMPORT_ROWS)) {
    const sideText = at(r, "side").toLowerCase();
    const side = /\bbuy\b|bought|^b$|purchase/.test(sideText)
      ? "buy"
      : /\bsell\b|sold|^s$/.test(sideText)
        ? "sell"
        : null;
    if (!side) {
      result.skipped["not-trade"]++;
      continue;
    }
    const pair = at(r, "pair") ? splitPair(at(r, "pair")) : null;
    const asset = cleanAsset(at(r, "asset")) || pair?.base || "";
    const quoteText = at(r, "quote");
    const quote = cleanAsset(quoteText.includes("/") ? (splitPair(quoteText)?.quote ?? "") : quoteText) || pair?.quote;
    // A sheet with no quote column is taken as US dollars (the documented simple format).
    if (quote && !usdLike(quote)) {
      result.skipped["not-usd"]++;
      continue;
    }
    const amount = cleanNumber(at(r, "amount"), commaDecimal);
    let price = cleanNumber(at(r, "price"), commaDecimal);
    if (!price && amount) {
      const total = cleanNumber(at(r, "total"), commaDecimal);
      const a = amount ? parseDec(amount) : null;
      if (total && a?.ok && !isZero(a.value)) {
        const t = parseDec(total);
        if (t.ok) price = toPlain(div(t.value, a.value, 18));
      }
    }
    if (!asset || !amount || !price || amount === "0") {
      result.skipped.unreadable++;
      continue;
    }
    let feeUsd: string | null = null;
    const feeText = at(r, "fee");
    if (feeText) {
      const fee = cleanNumber(feeText, commaDecimal);
      const feeAsset = cleanAsset(at(r, "feeAsset")) || (/[A-Za-z]+$/.exec(feeText.trim())?.[0] ?? "").toUpperCase();
      if (fee && fee !== "0") {
        if (!feeAsset || usdLike(feeAsset)) feeUsd = fee;
        else if (feeAsset === asset) {
          const f = parseDec(fee);
          const p = parseDec(price);
          if (f.ok && p.ok) feeUsd = toPlain(mul(f.value, p.value));
        } else result.feesLeftOut++;
      }
    }
    result.trades.push({ asset, side, amount, price, feeUsd, date: at(r, "date") || null });
  }
  if (result.trades.length === 0) return { ok: false, error: "no-trades" };
  return { ok: true, result };
}

const d = (text: string): Dec => {
  const parsed = parseDec(text);
  return parsed.ok ? parsed.value : ZERO;
};

/** Per coin: buys, sells, what the buys cost (fees included) and the average buy price. Largest cost first. */
export function summarizeTrades(trades: readonly ImportedTrade[]): AssetSummary[] {
  const by = new Map<string, { buys: number; sells: number; bought: Dec; sold: Dec; spent: Dec; fees: Dec }>();
  for (const t of trades) {
    const e = by.get(t.asset) ?? { buys: 0, sells: 0, bought: ZERO, sold: ZERO, spent: ZERO, fees: ZERO };
    if (t.side === "buy") {
      e.buys++;
      e.bought = add(e.bought, d(t.amount));
      e.spent = add(e.spent, mul(d(t.amount), d(t.price)));
      if (t.feeUsd) e.fees = add(e.fees, d(t.feeUsd));
    } else {
      e.sells++;
      e.sold = add(e.sold, d(t.amount));
    }
    by.set(t.asset, e);
  }
  return [...by]
    .filter(([, e]) => e.buys > 0)
    .map(([asset, e]) => {
      const cost = add(e.spent, e.fees);
      return {
        asset,
        buys: e.buys,
        sells: e.sells,
        bought: toPlain(e.bought),
        sold: toPlain(e.sold),
        cost: toPlain(cost),
        averageBuy: toPlain(div(cost, e.bought, 18)),
        feesUsd: toPlain(e.fees),
      };
    })
    .sort((a, b) => cmp(d(b.cost), d(a.cost)))
    .slice(0, MAX_IMPORT_ASSETS);
}

/**
 * One coin's buys as rows for the Profit Calculator: each buy as it is when there are few enough, else one row with
 * the total amount at the average price (the same cost and average; fees stay apart).
 */
export function buyRows(
  trades: readonly ImportedTrade[],
  asset: string,
  maxRows: number,
): { rows: { amount: string; price: string }[]; feesUsd: string; combined: boolean; sells: number } {
  const buys = trades.filter((t) => t.asset === asset && t.side === "buy");
  const fees = buys.reduce((sum, t) => (t.feeUsd ? add(sum, d(t.feeUsd)) : sum), ZERO);
  const sells = trades.filter((t) => t.asset === asset && t.side === "sell").length;
  if (buys.length <= maxRows)
    return {
      rows: buys.map((t) => ({ amount: t.amount, price: t.price })),
      feesUsd: toPlain(fees),
      combined: false,
      sells,
    };
  const amount = buys.reduce((sum, t) => add(sum, d(t.amount)), ZERO);
  const spent = buys.reduce((sum, t) => add(sum, mul(d(t.amount), d(t.price))), ZERO);
  return {
    rows: [{ amount: toPlain(amount), price: toPlain(div(spent, amount, 18)) }],
    feesUsd: toPlain(fees),
    combined: true,
    sells,
  };
}

/** Buy prices kept for the Portfolio (this browser only). */
export const BUY_PRICES_KEY = "crypy.portfolio.buyPrices";

export interface SavedBuyPrices {
  v: 1;
  importedAt: number;
  assets: AssetSummary[];
}

export function parseSavedBuyPrices(text: string | null): SavedBuyPrices | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Partial<SavedBuyPrices>;
    if (raw.v !== 1 || !Array.isArray(raw.assets)) return null;
    const num = (v: unknown) => (typeof v === "string" && /^\d{1,40}(\.\d{1,36})?$/.test(v) ? v : null);
    const assets: AssetSummary[] = [];
    for (const a of raw.assets.slice(0, MAX_IMPORT_ASSETS)) {
      if (!a || typeof a.asset !== "string") continue;
      const asset = cleanAsset(a.asset);
      const fields = [a.bought, a.sold, a.cost, a.averageBuy, a.feesUsd].map(num);
      if (!asset || fields.some((f) => f === null)) continue;
      const [bought, sold, cost, averageBuy, feesUsd] = fields as string[];
      const buys = Number.isInteger(a.buys) ? Number(a.buys) : 0;
      const sells = Number.isInteger(a.sells) ? Number(a.sells) : 0;
      assets.push({
        asset,
        buys,
        sells,
        bought: bought!,
        sold: sold!,
        cost: cost!,
        averageBuy: averageBuy!,
        feesUsd: feesUsd!,
      });
    }
    return {
      v: 1,
      importedAt: typeof raw.importedAt === "number" && Number.isFinite(raw.importedAt) ? raw.importedAt : 0,
      assets,
    };
  } catch {
    return null;
  }
}

/**
 * Today's price against the average buy price, for a coin held now: the change in % and, on the amount held, the
 * gain or loss in USD (an estimate: average cost, the file's prices, today's price).
 */
export function versusBuy(
  averageBuy: string,
  heldAmount: number,
  valueUsd: number,
): { percent: number; usd: number } | null {
  const avg = Number(averageBuy);
  if (!(avg > 0) || !(heldAmount > 0) || !Number.isFinite(valueUsd)) return null;
  const now = valueUsd / heldAmount;
  return { percent: now / avg - 1, usd: valueUsd - heldAmount * avg };
}
