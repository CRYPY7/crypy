"use client";

import { useId, useState } from "react";
import { type ImportResult, buyRows, summarizeTrades } from "@/lib/portfolio/buy-import";
import { BuyFileButton, type BuyImportStrings, importSummary } from "../shared/buy-file";
import { fill, inputClass } from "../shared/ui";
import { MAX_BUYS } from "./profit";

/**
 * F-102: fill the calculator's buys from an exchange's trade export. One coin at a time (chosen when the file has
 * several); more buys than the calculator's rows are combined into one row at their average price (the same cost).
 */
export function ImportBuys({
  s,
  onUse,
}: {
  s: BuyImportStrings;
  onUse: (buys: { amount: string; price: string }[], feesUsd: string) => void;
}) {
  const id = useId();
  const [file, setFile] = useState<{ result: ImportResult; assets: string[] } | null>(null);
  const [asset, setAsset] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState("");

  const use = (result: ImportResult, chosen: string) => {
    const filled = buyRows(result.trades, chosen, MAX_BUYS);
    onUse(filled.rows, filled.feesUsd === "0" ? "" : filled.feesUsd);
    const notes = [fill(s.used, { count: filled.rows.length, asset: chosen })];
    if (filled.combined) notes.push(fill(s.combined, { max: MAX_BUYS }));
    if (filled.sells) notes.push(fill(s.sellsIgnored, { count: filled.sells }));
    return notes;
  };

  return (
    <div className="mb-5 flex flex-col gap-2 border-b border-border pb-5 text-sm" data-testid="profit-import">
      <div className="flex flex-wrap items-center gap-2">
        <BuyFileButton
          s={s}
          onRead={(result) => {
            setError("");
            const assets = summarizeTrades(result.trades).map((a) => a.asset);
            const summary = importSummary(s, result, assets.length);
            if (assets.length === 0) {
              setFile(null);
              setLines([]);
              setError(s.errors["no-trades"]);
              return;
            }
            setFile({ result, assets });
            setAsset(assets[0]!);
            // One coin: use it at once; several: the visitor picks one.
            setLines(assets.length === 1 ? [...summary, ...use(result, assets[0]!)] : summary);
          }}
          onError={(message) => {
            setFile(null);
            setLines([]);
            setError(message);
          }}
        />
        {file && file.assets.length > 1 && (
          <>
            <label htmlFor={`${id}-asset`} className="sr-only">
              {s.choose}
            </label>
            <select
              id={`${id}-asset`}
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              className={`${inputClass} h-9 w-auto`}
              data-testid="profit-import-asset"
            >
              {file.assets.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="inline-flex h-9 items-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground"
              onClick={() =>
                setLines([...importSummary(s, file.result, file.assets.length), ...use(file.result, asset)])
              }
            >
              {s.use}
            </button>
          </>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{s.hint}</p>
      {error && (
        <p role="alert" className="text-critical">
          {error}
        </p>
      )}
      {lines.length > 0 && (
        <ul role="status" className="flex flex-col gap-0.5 text-muted-foreground" data-testid="profit-import-status">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
