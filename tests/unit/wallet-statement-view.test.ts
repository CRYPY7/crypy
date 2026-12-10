import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import en from "@/../messages/en.json";
import ru from "@/../messages/ru.json";
import zh from "@/../messages/zh-CN.json";
import { checkText } from "@/lib/statement/check-text";
import { monthTotals, statementClock, statementLink } from "@/lib/statement/clock";
import type { StatementRow } from "@/lib/statement/compute";
import { statementCsv, statementJson, statementXlsx, xlsxAmount } from "@/lib/statement/files";
import { statementPdf } from "@/lib/statement/pdf";
import { periodDays, presetPeriod } from "@/lib/statement/periods";
import {
  amountDigits,
  chartScale,
  exactAmount,
  fileName,
  fixedAmount,
  shortDate,
  signed,
} from "@/lib/statement/present";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import { type StatementView, type StatementViewRow, newestRows } from "@/lib/statement/view";

const s = en.utilities.walletStatement;
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const row = (n: number, over: Partial<StatementViewRow> = {}): StatementViewRow => ({
  id: `${n}`,
  hash: hash(n),
  block: n,
  time: Date.parse("2026-11-02T10:00:00Z") / 1000,
  kind: "received",
  who: `0x${"b".repeat(40)}`,
  name: null,
  in: "1000000",
  out: "0",
  fee: null,
  balance: "2000000",
  usd: 1,
  zero: false,
  ...over,
});
const view = (over: Partial<StatementView> = {}): StatementView => ({
  chain: "ethereum",
  wallet: `0x${"a".repeat(40)}`,
  token: { address: `0x${"d".repeat(40)}`, symbol: "USDC", name: "USD Coin" },
  symbol: "USDC",
  decimals: 6,
  from: "2026-11-01",
  to: "2026-11-30",
  coveredTo: "2026-11-30",
  cut: false,
  fromBlock: "10",
  toBlock: "1234",
  status: "matches",
  opening: "1000000",
  closing: "2000000",
  totalIn: "1000000",
  totalOut: "0",
  fees: "0",
  feesUnread: 0,
  unexplained: "0",
  chart: [
    { day: "2026-11-01", balance: "1000000" },
    { day: "2026-11-02", balance: "2000000" },
  ],
  cameFrom: [],
  wentTo: [],
  counts: { all: 1, received: 1, sent: 0, fees: 0, zero: 0 },
  rows: [row(1)],
  hiddenRows: 0,
  daysWithoutPrice: 0,
  full: true,
  createdAt: "2026-12-10T10:00:00.000Z",
  ...over,
});

const clockOf = (v: StatementView, zone = "Asia/Karachi", locale = "en") => statementClock(v, locale, zone);

describe("times in the reader's own zone", () => {
  const at = Date.parse("2026-11-02T20:30:05Z") / 1000;
  it("show the local date, time and offset, to the second", () => {
    const clock = clockOf(view());
    expect(clock.date(at)).toBe("Nov 3, 2026");
    expect(clock.time(at)).toBe("1:30:05 AM");
    expect(clock.stamp(at)).toBe("2026-11-03 01:30:05");
    expect(clock.zone).toBe("UTC+5");
    expect(clockOf(view(), "UTC").zone).toBe("UTC");
    expect(clockOf(view(), "Asia/Kolkata").zone).toBe("UTC+5:30");
    expect(clockOf(view(), "Europe/Moscow", "ru").time(at)).toBe("23:30:05");
  });
  it("name both offsets when the clocks changed in the period", () => {
    expect(clockOf(view({ from: "2026-10-15" }), "America/New_York").zone).toBe("UTC-4 / UTC-5");
  });
});

describe("totals by month", () => {
  it("add up per UTC month, and are left out when they can't be complete", () => {
    const chart = [
      { day: "2026-10-31", balance: "5" },
      { day: "2026-11-01", balance: "7" },
      { day: "2026-11-02", balance: "9" },
    ];
    const rows = [row(1, { time: Date.parse("2026-10-31T23:59:59Z") / 1000, in: "3" }), row(2, { in: "2", fee: "1" })];
    expect(monthTotals(view({ chart, rows }))).toEqual([
      { month: "2026-10", in: 3n, out: 0n, fees: 0n, closing: "5" },
      { month: "2026-11", in: 2n, out: 0n, fees: 1n, closing: "9" },
    ]);
    expect(monthTotals(view())).toEqual([]);
    expect(monthTotals(view({ chart, rows, hiddenRows: 1 }))).toEqual([]);
    expect(monthTotals(view({ chart, rows: [row(1, { time: null })] }))).toEqual([]);
  });
});

describe("the link in the PDF", () => {
  it("keeps the wallet out of what a browser sends to a server", () => {
    const url = new URL(statementLink("https://crypy.org/en/tools/wallet-statement", view()));
    expect(url.search).toBe("");
    expect(new URLSearchParams(url.hash.slice(1)).get("wallet")).toBe(`0x${"a".repeat(40)}`);
    expect(statementLink("https://crypy.org/x", view({ token: null }))).toContain("token=native");
  });
});

describe("statement periods", () => {
  it("are whole closed UTC days", () => {
    expect(presetPeriod("lastMonth", "2026-01-31")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetPeriod("lastQuarter", "2026-02-10")).toEqual({ from: "2025-10-01", to: "2025-12-31" });
    expect(presetPeriod("last30", "2026-12-10")).toEqual({ from: "2026-11-10", to: "2026-12-09" });
    expect(periodDays(presetPeriod("last30", "2026-12-10"))).toBe(30);
    expect(periodDays(presetPeriod("last12", "2026-12-10"))).toBe(365);
    expect(periodDays({ from: "2026-11-01", to: "2026-11-01" })).toBe(1);
  });
});

describe("statement amounts", () => {
  it("line up, and something tiny is never shown as nothing", () => {
    expect(fixedAmount("1250500000", 6, "en", 2)).toBe("1,250.50");
    expect(fixedAmount("1", 6, "en", 2)).toBe("<0.01");
    expect(fixedAmount("0", 6, "en", 2)).toBe("0.00");
    expect(fixedAmount("1250500000", 6, "ru", 2)).toMatch(/^1\s?250,50$/);
    expect(exactAmount("-1250500000", 6)).toBe("-1250.5");
    expect(exactAmount("123456789012345678901234567", 18)).toBe("123456789.012345678901234567");
    expect(signed("−", "0", "0.00")).toBe("0.00");
    expect(signed("−", "5", "5")).toBe("−5");
  });

  it("use one number of decimals per statement", () => {
    expect(amountDigits(view({ closing: "200000000" }))).toBe(2);
    expect(amountDigits(view())).toBe(4);
    expect(amountDigits(view({ token: null, decimals: 18 }))).toBe(6);
  });

  it("name the year when the period touches two", () => {
    expect(shortDate({ from: "2026-11-01", to: "2026-11-30" })("2026-11-02", "en")).toBe("Nov 2");
    expect(shortDate({ from: "2025-12-10", to: "2026-12-09" })("2025-12-19", "en")).toBe("Dec 19, 2025");
  });

  it("scale the chart to a round top, also for an empty wallet", () => {
    expect(chartScale([{ balance: "0" }], 6)).toMatchObject({ top: 1, ticks: [0] });
    const { top, values } = chartScale([{ balance: "120133880000" }], 6);
    expect(top).toBeGreaterThanOrEqual(values[0]!);
  });
});

describe("a limited view", () => {
  const raw = (n: number, zero = false) =>
    ({ id: `${n}`, in: zero ? 0n : 1n, out: 0n, kind: "received" }) as unknown as StatementRow;
  it("keeps the newest rows that moved something", () => {
    const rows = [raw(1), raw(2), raw(3, true), raw(4)];
    expect(newestRows(rows, 2)).toEqual({ rows: rows.slice(1), hidden: 1 });
    expect(newestRows(rows, 3).hidden).toBe(0);
  });
});

describe("the balance check in words", () => {
  const say = (over: Partial<StatementView>) => checkText(view(over), s, "en", (r) => r);
  it("says it matches only when the whole period was proven", () => {
    expect(say({})).toMatchObject({ title: s.check.matches, tone: "good" });
    for (const status of ["difference", "incomplete", "unavailable"] as const)
      expect(say({ status, unexplained: "5" })).toMatchObject({ tone: "warn" });
    const cut = say({ cut: true, coveredTo: "2026-11-12" });
    expect(cut.tone).toBe("warn");
    expect(cut.title).toContain("November 12, 2026");
    expect(say({ status: "incomplete", unexplained: "5" }).text).toContain("5 USDC");
  });
});

describe("statement files", () => {
  it("hold exact amounts, and no cell can run as a formula", () => {
    const v = view({ rows: [row(1, { name: "=HYPERLINK(1)", in: "1234567" })] });
    const csv = statementCsv(v, s, "ETH", clockOf(v));
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Date and time (UTC+5)");
    expect(lines[2]).toContain("2026-11-02 15:00:00,2026-11-02 10:00:00");
    expect(lines[2]).toContain("1.234567");
    expect(csv).not.toMatch(/(^|,|")=HYPERLINK/m);
    expect(lines[3]).toContain(s.result.closing);
    const json = JSON.parse(statementJson(v));
    expect(json.movements[0]).toMatchObject({ in: "1.234567", transaction: hash(1) });
    expect(json.check).toEqual({ status: "matches", unexplained: "0", coversWholePeriod: true });
    expect(statementXlsx(v, s, "ETH", clockOf(v)).length).toBeGreaterThan(1000);
    expect(fileName(v)).toBe("crypy-statement-usdc-ethereum-2026-11-01-to-2026-11-30");
    expect(fileName(view({ symbol: "../€" }))).toContain("crypy-statement-token-");
  });

  it("write a number to Excel only when Excel can hold it exactly", () => {
    expect(xlsxAmount("1250.5")).toBe(1250.5);
    expect(xlsxAmount("123456789.012345678")).toBe("123456789.012345678");
  });
});

describe("the statement PDF", () => {
  const font = new Uint8Array(readFileSync("public/fonts/geist-regular.ttf"));
  const make = (v: StatementView, locale = "en", strings: WalletStatementStrings = s) =>
    statementPdf(v, font, {
      s: strings,
      locale,
      chainName: "Ethereum",
      nativeSymbol: "ETH",
      explorer: "https://etherscan.io",
      url: "crypy.org/en/tools/wallet-statement",
      nameOf: () => "0xbbbb…bbbb",
      check: checkText(v, strings, locale, (r) => r),
      clock: clockOf(v, "Asia/Karachi", locale),
    }).then((b) => Buffer.from(b));
  const pages = (pdf: Buffer) => Number(/\/Type\s*\/Pages[^>]*\/Count (\d+)/.exec(pdf.toString("latin1"))?.[1]);

  it("is a complete file that links every transaction to the explorer", async () => {
    const pdf = await make(view());
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-1.")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain(`https://etherscan.io/tx/${hash(1)}`);
    const start = Number(/startxref\s+(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    expect(pages(pdf)).toBe(2);
  });

  it("grows with the movements and works in Russian and Chinese, with fees, and for an empty period", async () => {
    const many = Array.from({ length: 120 }, (_, i) => row(i + 1, { fee: "21000", in: "123456789012345" }));
    expect(pages(await make(view({ token: null, rows: many })))).toBeGreaterThan(4);
    expect((await make(view(), "ru", ru.utilities.walletStatement)).length).toBeGreaterThan(10_000);
    expect((await make(view(), "zh-CN", zh.utilities.walletStatement)).toString("latin1")).toContain("STSong");
    expect(pages(await make(view({ rows: [], chart: [], opening: null, closing: null, status: "unavailable" })))).toBe(
      2,
    );
  });

  it("keeps the columns apart when amounts are long", async () => {
    const big = "987654321098765432100000000";
    const pdf = await make(
      view({
        token: null,
        decimals: 18,
        opening: big,
        closing: big,
        rows: [row(1, { in: big, balance: big, fee: "21000000000000000" })],
      }),
    );
    const text = pdf.toString("latin1");
    const streams = [...text.matchAll(/\/FlateDecode[^]*?stream\r?\n/g)].map((m) => m.index + m[0].length);
    for (const at of streams) expect(() => inflateSync(pdf.subarray(at), { finishFlush: 2 })).not.toThrow();
    expect(text).not.toContain("NaN");
  });
});
