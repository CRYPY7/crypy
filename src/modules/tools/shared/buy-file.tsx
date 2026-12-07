"use client";

import { FileUp } from "lucide-react";
import { useId } from "react";
import type enMessages from "@/../messages/en.json";
import { type ImportResult, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, importTrades } from "@/lib/portfolio/buy-import";
import { fill } from "./ui";

export type BuyImportStrings = (typeof enMessages)["utilities"]["buyImport"];

const button =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted";

/** What a read file said, in the visitor's words: counts read, and each kind of row left out. */
export function importSummary(s: BuyImportStrings, result: ImportResult, assets: number): string[] {
  const lines = [fill(s.read, { trades: result.trades.length, assets })];
  if (result.skipped["not-usd"]) lines.push(fill(s.skippedNotUsd, { count: result.skipped["not-usd"] }));
  if (result.skipped["not-trade"]) lines.push(fill(s.skippedNotTrade, { count: result.skipped["not-trade"] }));
  if (result.skipped.unreadable) lines.push(fill(s.skippedUnreadable, { count: result.skipped.unreadable }));
  if (result.feesLeftOut) lines.push(fill(s.feesLeftOut, { count: result.feesLeftOut }));
  if (result.cut) lines.push(fill(s.cut, { max: MAX_IMPORT_ROWS }));
  return lines;
}

/**
 * F-102 / F-240: choose a trade export (CSV) and read it in this browser. Nothing is uploaded; the file's own prices
 * are used and nothing is looked up.
 */
export function BuyFileButton({
  s,
  onRead,
  onError,
}: {
  s: BuyImportStrings;
  onRead: (result: ImportResult) => void;
  onError: (message: string) => void;
}) {
  const id = useId();
  const read = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return onError(s.errors["too-large"]);
    let text: string;
    try {
      text = await file.text();
    } catch {
      return onError(s.errors.read);
    }
    const answer = importTrades(text);
    if (answer.ok) onRead(answer.result);
    else onError(s.errors[answer.error]);
  };
  return (
    <>
      <label htmlFor={`${id}-file`} className={button}>
        <FileUp className="size-4" aria-hidden="true" />
        {s.button}
      </label>
      <input
        id={`${id}-file`}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        className="sr-only"
        data-testid="buy-file"
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
