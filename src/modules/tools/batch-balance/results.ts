/**
 * Batch Balance Scanner results: rows, values, totals, sorting, filtering and CSV. Pure and unit-tested.
 * Amounts stay raw integers (strings) until they are formatted; USD values use the scan's on-chain prices and are
 * only added up for assets that have a reliable price.
 */
import type { Entry } from "./parse";

export type AccountType = "wallet" | "contract" | "delegated";

/** An asset column: the native coin, or a token that may exist on several chains. */
export interface ScanAsset {
  key: string;
  symbol: string;
  name: string;
  /** Per chain key: the token contract and decimals; missing = not on that chain. Native: address "native". */
  chains: Record<string, { address: string; decimals: number } | undefined>;
}

export interface ScanRow {
  entry: Entry;
  chain: string;
  status: "ok" | "failed" | "pending";
  type: AccountType | null;
  /** Per asset key: raw balance; null = not readable; undefined = asset not on this chain. */
  balances: Record<string, string | null | undefined>;
  block: string | null;
}

export interface ScanPrices {
  /** Per chain: "native" and lower-case token addresses → USD. */
  [chain: string]: Record<string, number>;
}

export function toNumber(raw: string, decimals: number): number {
  // Precise enough for display and sorting; exact amounts are formatted from the raw string.
  const value = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  return Number(value / base) + Number(value % base) / 10 ** decimals;
}

function priceOf(prices: ScanPrices, asset: ScanAsset, chain: string): number | undefined {
  const deployment = asset.chains[chain];
  if (!deployment) return undefined;
  return prices[chain]?.[deployment.address === "native" ? "native" : deployment.address.toLowerCase()];
}

/** USD value of one asset in one row, or null when it has no price or no readable balance. */
export function cellUsd(row: ScanRow, asset: ScanAsset, prices: ScanPrices): number | null {
  const raw = row.balances[asset.key];
  const deployment = asset.chains[row.chain];
  const price = priceOf(prices, asset, row.chain);
  if (!raw || !deployment || price === undefined) return null;
  return toNumber(raw, deployment.decimals) * price;
}

export function rowUsd(row: ScanRow, assets: ScanAsset[], prices: ScanPrices): number {
  return assets.reduce((sum, asset) => sum + (cellUsd(row, asset, prices) ?? 0), 0);
}

export function isEmptyRow(row: ScanRow): boolean {
  return (
    row.status === "ok" && Object.values(row.balances).every((raw) => raw === undefined || raw === null || raw === "0")
  );
}

export interface AssetTotal {
  asset: ScanAsset;
  /** Per chain: raw total and decimals. */
  perChain: { chain: string; raw: string; decimals: number }[];
  usd: number | null;
}

export interface ScanSummary {
  addresses: number;
  checks: number;
  withBalance: number;
  empty: number;
  failed: number;
  totalUsd: number;
  assetTotals: AssetTotal[];
  blocks: Record<string, string>;
}

export function summarize(rows: ScanRow[], assets: ScanAsset[], prices: ScanPrices, addressCount: number): ScanSummary {
  const withBalance = new Set<string>();
  const anyFailed = new Set<string>();
  const blocks: Record<string, string> = {};
  for (const row of rows) {
    const key = row.entry.address.toLowerCase();
    if (row.status === "failed" || row.status === "pending") anyFailed.add(key);
    if (row.status === "ok" && !isEmptyRow(row)) withBalance.add(key);
    if (row.block && !blocks[row.chain]) blocks[row.chain] = row.block;
  }
  // Empty = every check of the address succeeded and found nothing (one still being read or failed isn't empty yet).
  const empty = new Set(
    rows
      .filter((r) => !withBalance.has(r.entry.address.toLowerCase()) && !anyFailed.has(r.entry.address.toLowerCase()))
      .map((r) => r.entry.address.toLowerCase()),
  );
  const assetTotals: AssetTotal[] = assets.map((asset) => {
    const perChain = new Map<string, { raw: bigint; decimals: number }>();
    let usd: number | null = null;
    for (const row of rows) {
      const raw = row.balances[asset.key];
      const deployment = asset.chains[row.chain];
      if (!raw || !deployment) continue;
      const entry = perChain.get(row.chain) ?? { raw: 0n, decimals: deployment.decimals };
      entry.raw += BigInt(raw);
      perChain.set(row.chain, entry);
      const value = cellUsd(row, asset, prices);
      if (value !== null) usd = (usd ?? 0) + value;
    }
    return {
      asset,
      perChain: [...perChain].map(([chain, v]) => ({ chain, raw: v.raw.toString(), decimals: v.decimals })),
      usd,
    };
  });
  return {
    addresses: addressCount,
    checks: rows.length,
    withBalance: withBalance.size,
    empty: empty.size,
    failed: rows.filter((r) => r.status === "failed").length,
    totalUsd: rows.reduce((sum, row) => sum + rowUsd(row, assets, prices), 0),
    assetTotals,
    blocks,
  };
}

export type SortKey = "index" | "label" | "chain" | "value" | `asset:${string}`;

export interface ViewOptions {
  search: string;
  chain: string | null;
  hideEmpty: boolean;
  sort: SortKey;
  descending: boolean;
  /** ENS names (lower-case address → name): searched too. */
  names?: Readonly<Record<string, string | null>>;
  /** An extra filter (e.g. "can't pay gas"). */
  only?: (row: ScanRow) => boolean;
}

export function viewRows(rows: ScanRow[], assets: ScanAsset[], prices: ScanPrices, options: ViewOptions): ScanRow[] {
  const query = options.search.trim().toLowerCase();
  const filtered = rows.filter(
    (row) =>
      (!options.chain || row.chain === options.chain) &&
      (!options.hideEmpty || !isEmptyRow(row)) &&
      (!options.only || options.only(row)) &&
      (!query ||
        row.entry.address.toLowerCase().includes(query) ||
        row.entry.label.toLowerCase().includes(query) ||
        !!options.names?.[row.entry.address.toLowerCase()]?.includes(query)),
  );
  // Keys and original positions are computed once per row (not per comparison): big scans sort tens of thousands
  // of rows, and many share a key (empty wallets).
  const position = new Map(rows.map((row, i) => [row, i]));
  const keyOf = (row: ScanRow): number | string => {
    if (options.sort === "value") return rowUsd(row, assets, prices);
    if (options.sort === "label") return row.entry.label.toLowerCase();
    if (options.sort === "chain") return row.chain;
    if (options.sort.startsWith("asset:")) {
      const asset = assets.find((a) => a.key === options.sort.slice(6));
      const raw = asset ? row.balances[asset.key] : null;
      const deployment = asset?.chains[row.chain];
      return raw && deployment ? toNumber(raw, deployment.decimals) : -1;
    }
    return position.get(row) ?? 0;
  };
  const direction = options.descending ? -1 : 1;
  return filtered
    .map((row) => ({ row, key: keyOf(row), at: position.get(row) ?? 0 }))
    .sort((a, b) => (a.key === b.key ? a.at - b.at : (a.key < b.key ? -1 : 1) * direction))
    .map((x) => x.row);
}

/** Keeps spreadsheet apps from running a cell as a formula (CSV injection). */
export function safeCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** Plain decimal text for CSV (no grouping, dot decimal), exact. */
export function plainAmount(raw: string, decimals: number): string {
  const value = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  const fraction = decimals > 0 ? (value % base).toString().padStart(decimals, "0").replace(/0+$/, "") : "";
  return fraction ? `${value / base}.${fraction}` : (value / base).toString();
}

type ExportHeaders = { label: string; address: string; chain: string; type: string; value: string; status: string };

/** The exported table: header and rows, amounts as exact plain decimals, value in USD (2 decimals) or "". */
export function exportTable(
  rows: ScanRow[],
  assets: ScanAsset[],
  prices: ScanPrices,
  headers: ExportHeaders,
  chainName: (key: string) => string,
  typeName: (type: AccountType | null) => string,
  statusName: (status: ScanRow["status"]) => string,
  /** Columns added at the end (ENS name, gas). */
  extra?: { head: readonly string[]; cells: (row: ScanRow) => string[] },
): { head: string[]; body: string[][] } {
  const head = [
    headers.label,
    headers.address,
    headers.chain,
    headers.type,
    ...assets.map((a) => a.symbol),
    headers.value,
    headers.status,
    ...(extra?.head ?? []),
  ];
  const body = rows.map((row) => {
    const cells = assets.map((asset) => {
      const raw = row.balances[asset.key];
      const deployment = asset.chains[row.chain];
      return raw && deployment ? plainAmount(raw, deployment.decimals) : "";
    });
    return [
      row.entry.label,
      row.entry.address,
      chainName(row.chain),
      typeName(row.type),
      ...cells,
      row.status === "ok" ? rowUsd(row, assets, prices).toFixed(2) : "",
      statusName(row.status),
      ...(extra?.cells(row) ?? []),
    ];
  });
  return { head, body };
}

export function toCsv(...args: Parameters<typeof exportTable>): string {
  const { head, body } = exportTable(...args);
  // A byte-order mark lets Excel open UTF-8 labels correctly.
  return "\ufeff" + [head, ...body].map((cells) => cells.map((c) => safeCell(String(c))).join(",")).join("\r\n");
}

/**
 * Rows for the Excel export (X-07): the same table, with amounts and values as numbers so they can be added up.
 * Excel keeps 15 significant digits; the CSV and JSON files keep every digit.
 */
export function toXlsxRows(...args: Parameters<typeof exportTable>): (string | number | null)[][] {
  const { head, body } = exportTable(...args);
  const assetCount = args[1].length;
  const numeric = (i: number) => i >= 4 && i < 4 + assetCount + 1;
  return [head, ...body.map((cells) => cells.map((c, i) => (numeric(i) ? (c === "" ? null : Number(c)) : c)))];
}

/** The JSON export (X-07): exact amounts as decimal strings, raw integers and decimals, per address and chain. */
export function toJson(
  rows: ScanRow[],
  assets: ScanAsset[],
  prices: ScanPrices,
  scannedAt: Date,
  blocks: Record<string, string>,
  /** Fields added to each row (ENS name, gas). */
  extra?: (row: ScanRow) => Record<string, unknown>,
): string {
  return JSON.stringify(
    {
      source: "CRYPY Batch Balance Scanner",
      scannedAt: scannedAt.toISOString(),
      blocks,
      pricesUsd: "Estimated from on-chain DEX prices at scan time; null when no reliable price.",
      rows: rows.map((row) => ({
        label: row.entry.label,
        address: row.entry.address,
        chain: row.chain,
        type: row.type,
        status: row.status,
        block: row.block,
        balances: assets.flatMap((asset) => {
          const raw = row.balances[asset.key];
          const deployment = asset.chains[row.chain];
          if (raw === undefined || !deployment) return [];
          const usd = cellUsd(row, asset, prices);
          return [
            {
              symbol: asset.symbol,
              contract: deployment.address,
              decimals: deployment.decimals,
              raw,
              amount: raw === null ? null : plainAmount(raw, deployment.decimals),
              usd: usd === null ? null : Math.round(usd * 100) / 100,
            },
          ];
        }),
        valueUsd: row.status === "ok" ? Math.round(rowUsd(row, assets, prices) * 100) / 100 : null,
        ...extra?.(row),
      })),
    },
    null,
    2,
  );
}
