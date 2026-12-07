import { csvCell } from "@/lib/activity/evaluate";
import { formatAmount } from "@/lib/format/amount";
import type { ChainHoldings } from "./holdings";

/**
 * Wallet export (F-235): the address page's balances as CSV, built in the browser from what the page already read
 * (no extra provider calls). Amounts are exact decimals; USD values are from on-chain DEX prices and empty when no
 * reliable price exists; likely-spam tokens are included and marked. Cells are spreadsheet-safe (csvCell).
 */
export const HOLDINGS_CSV_HEADER = [
  "address",
  "chain",
  "asset",
  "name",
  "contract",
  "amount",
  "price_usd",
  "value_usd",
  "likely_spam",
] as const;

export function holdingsCsv(address: string, chains: readonly ChainHoldings[]): string {
  const rows = chains.flatMap((c) =>
    [...c.visible, ...c.hidden].map((h) =>
      [
        address.toLowerCase(),
        c.chain,
        h.symbol,
        h.name,
        h.kind === "native" ? "native" : (h.address ?? ""),
        formatAmount(h.amount.raw, h.amount.decimals, "en", h.amount.decimals).replace(/,/g, ""),
        h.priceUsd !== undefined ? String(h.priceUsd) : "",
        h.valueUsd !== undefined ? h.valueUsd.toFixed(2) : "",
        h.spam ? "yes" : "no",
      ]
        .map((v) => csvCell(String(v)))
        .join(","),
    ),
  );
  // BOM so spreadsheet apps read UTF-8; CRLF line ends (RFC 4180).
  return `﻿${[HOLDINGS_CSV_HEADER.join(","), ...rows].join("\r\n")}`;
}
