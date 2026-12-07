"use client";

import { Receipt, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import {
  type AssetSummary,
  BUY_PRICES_KEY,
  type SavedBuyPrices,
  parseSavedBuyPrices,
  summarizeTrades,
} from "@/lib/portfolio/buy-import";
import { formatUsd } from "@/lib/format/money";
import { BuyFileButton, type BuyImportStrings, importSummary } from "../shared/buy-file";
import { Panel, fill } from "../shared/ui";

/** A tiny external store over localStorage (as the saved wallets), so every open tab stays in step. */
const listeners = new Set<() => void>();
let memoryCopy: string | null = null;
function read(): string | null {
  try {
    return window.localStorage.getItem(BUY_PRICES_KEY) ?? memoryCopy;
  } catch {
    return memoryCopy;
  }
}
function write(saved: SavedBuyPrices | null) {
  memoryCopy = saved ? JSON.stringify(saved) : null;
  try {
    if (memoryCopy) window.localStorage.setItem(BUY_PRICES_KEY, memoryCopy);
    else window.localStorage.removeItem(BUY_PRICES_KEY);
  } catch {
    // Storage blocked: the in-memory copy keeps this visit working.
  }
  for (const l of listeners) l();
}
function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === BUY_PRICES_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The buy prices imported in this browser, by coin symbol (upper case). */
export function useBuyPrices(): Map<string, AssetSummary> {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const saved = parseSavedBuyPrices(raw);
  return new Map((saved?.assets ?? []).map((a) => [a.asset, a]));
}

/**
 * Only coins and CRYPY's checked list of well-known tokens are matched to a buy price, by symbol, so a look-alike
 * token can never borrow the price of the real one.
 */
export const matchesBuyPrice = (holdingKey: string) =>
  holdingKey.startsWith("native:") || holdingKey.startsWith("asset:");

const button =
  "inline-flex h-9 items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";

/**
 * F-240: buy prices from an exchange's trade export, kept in this browser only, shown next to the Portfolio's
 * holdings ("vs. your buy"). Free; nothing is uploaded or looked up.
 */
export function BuyPrices({ s, locale }: { s: BuyImportStrings; locale: string }) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const saved = parseSavedBuyPrices(raw);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState("");
  const amount = (text: string) => new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 }).format(Number(text));

  return (
    <Panel className="flex flex-col gap-3" data-testid="buy-prices">
      <div className="flex items-center gap-2">
        <Receipt className="size-[18px] text-primary" aria-hidden="true" />
        <h2 className="font-sans text-lg font-semibold">{s.title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{s.intro}</p>
      <div className="flex flex-wrap items-center gap-2">
        <BuyFileButton
          s={s}
          onRead={(result) => {
            const assets = summarizeTrades(result.trades);
            setError("");
            setLines(importSummary(s, result, assets.length));
            // A new file replaces the buy prices read before (one file = one picture of your buys).
            write(assets.length ? { v: 1, importedAt: Date.now(), assets } : null);
          }}
          onError={(message) => {
            setLines([]);
            setError(message);
          }}
        />
        {saved && saved.assets.length > 0 && (
          <button
            type="button"
            className={button}
            onClick={() => {
              write(null);
              setLines([]);
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {s.clear}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{s.hint}</p>
      {error && (
        <p role="alert" className="text-sm text-critical">
          {error}
        </p>
      )}
      {lines.length > 0 && (
        <ul
          role="status"
          className="flex flex-col gap-0.5 text-sm text-muted-foreground"
          data-testid="buy-prices-status"
        >
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {saved && saved.assets.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm" data-testid="buy-prices-table">
            <thead className="border-y border-border text-muted-foreground">
              <tr>
                <th className="px-2 py-2 text-start font-medium">{s.colCoin}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colAverage}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colBought}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colCost}</th>
                <th className="px-2 py-2 text-end font-medium">{s.colTrades}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {saved.assets.map((a) => (
                <tr key={a.asset}>
                  <td className="px-2 py-2 font-medium">
                    <bdi>{a.asset}</bdi>
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">{formatUsd(Number(a.averageBuy), locale)}</td>
                  <td className="px-2 py-2 text-end tabular-nums">{amount(a.bought)}</td>
                  <td className="px-2 py-2 text-end tabular-nums">{formatUsd(Number(a.cost), locale)}</td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {fill(s.trades, { buys: a.buys, sells: a.sells })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{s.note}</p>
    </Panel>
  );
}
