/** The Wallet Statement as CSV, Excel and JSON. Amounts are exact; every row is included, zero-amount ones too. */
import type { WalletStatementStrings } from "./strings";
import { csvCell } from "@/lib/activity/evaluate";
import { type XlsxCell, buildXlsx } from "@/lib/export/xlsx";
import { exactAmount } from "./present";
import type { StatementView } from "./view";

type Cell = { text: string } | { amount: string } | { value: number | null };

function table(view: StatementView, s: WalletStatementStrings, nativeSymbol: string) {
  const header = [
    s.files.time,
    s.cols.type,
    s.cols.who,
    s.files.name,
    `${s.cols.in} (${view.symbol})`,
    `${s.cols.out} (${view.symbol})`,
    s.files.feeCoin.replace("{symbol}", nativeSymbol),
    `${s.cols.balance} (${view.symbol})`,
    s.files.valueUsd,
    s.files.hash,
    s.files.block,
  ];
  const amount = (raw: string | null, decimals = view.decimals): Cell =>
    raw === null || raw === "0" ? { text: "" } : { amount: exactAmount(raw, decimals) };
  const balance = (raw: string | null): Cell =>
    raw === null ? { text: "" } : { amount: exactAmount(raw, view.decimals) };
  const edge = (day: string, label: string, raw: string | null, block: string): Cell[] => [
    { text: day },
    { text: label },
    { text: "" },
    { text: "" },
    { text: "" },
    { text: "" },
    { text: "" },
    balance(raw),
    { value: null },
    { text: "" },
    { value: Number(block) },
  ];
  const rows: Cell[][] = view.rows.map((r) => [
    { text: r.time === null ? "" : new Date(r.time * 1000).toISOString().slice(0, 19).replace("T", " ") },
    { text: s.kinds[r.kind] },
    { text: r.who ?? "" },
    { text: r.name ?? "" },
    amount(r.in),
    amount(r.out),
    amount(r.fee, 18),
    balance(r.balance),
    { value: r.usd === null ? null : Math.round(r.usd * 100) / 100 },
    { text: r.hash },
    { value: r.block },
  ]);
  return {
    header,
    rows: [
      edge(view.from, s.result.opening, view.opening, view.fromBlock),
      ...rows,
      edge(view.coveredTo, s.result.closing, view.closing, view.toBlock),
    ],
  };
}

export function statementCsv(view: StatementView, s: WalletStatementStrings, nativeSymbol: string): string {
  const { header, rows } = table(view, s, nativeSymbol);
  const cell = (c: Cell) =>
    "text" in c ? csvCell(c.text) : "amount" in c ? c.amount : c.value === null ? "" : String(c.value);
  // The mark at the start tells Excel the file is UTF-8.
  return `﻿${[header.map(csvCell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n")}\r\n`;
}

/** Excel keeps 15 digits of a number, so a longer amount is written as text rather than changed. */
export function xlsxAmount(text: string): XlsxCell {
  return text.replace(/[-.]/g, "").replace(/^0+/, "").length <= 15 ? Number(text) : text;
}

export function statementXlsx(view: StatementView, s: WalletStatementStrings, nativeSymbol: string): Uint8Array {
  const { header, rows } = table(view, s, nativeSymbol);
  return buildXlsx(
    [
      header,
      ...rows.map((r) =>
        r.map((c): XlsxCell => ("text" in c ? c.text : "amount" in c ? xlsxAmount(c.amount) : c.value)),
      ),
    ],
    { sheetName: s.files.sheet, widths: [20, 18, 44, 24, 20, 20, 18, 20, 16, 68, 12] },
  );
}

export function statementJson(view: StatementView): string {
  const exact = (raw: string | null, decimals = view.decimals) => (raw === null ? null : exactAmount(raw, decimals));
  return JSON.stringify(
    {
      source: "crypy.org",
      note: "Report of public blockchain data. Amounts are exact decimal strings; days and times are UTC.",
      createdAt: view.createdAt,
      network: view.chain,
      wallet: view.wallet,
      token: view.token,
      symbol: view.symbol,
      period: { from: view.from, to: view.coveredTo, fromBlock: view.fromBlock, toBlock: view.toBlock },
      check: { status: view.status, unexplained: exact(view.unexplained), coversWholePeriod: !view.cut },
      opening: exact(view.opening),
      totalIn: exact(view.totalIn),
      totalOut: exact(view.totalOut),
      networkFees: exact(view.fees, 18),
      closing: exact(view.closing),
      movements: view.rows.map((r) => ({
        time: r.time === null ? null : new Date(r.time * 1000).toISOString(),
        block: r.block,
        transaction: r.hash,
        type: r.kind,
        counterparty: r.who,
        counterpartyName: r.name,
        in: exact(r.in),
        out: exact(r.out),
        networkFee: exact(r.fee, 18),
        balance: exact(r.balance),
        valueThatDayUsd: r.usd === null ? null : Math.round(r.usd * 100) / 100,
      })),
    },
    null,
    2,
  );
}
