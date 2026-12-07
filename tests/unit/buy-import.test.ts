/** F-102 / F-240: buy prices from exchange CSV exports, read in the browser (no network). */
import { describe, expect, it } from "vitest";
import {
  buyRows,
  cleanNumber,
  importTrades,
  parseCsv,
  parseSavedBuyPrices,
  splitPair,
  summarizeTrades,
  versusBuy,
} from "@/lib/portfolio/buy-import";

const ok = (text: string) => {
  const r = importTrades(text);
  if (!r.ok) throw new Error(r.error);
  return r.result;
};

describe("reading CSV text", () => {
  it("handles quotes, doubled quotes, new lines in quotes, semicolons and a BOM", () => {
    expect(parseCsv('﻿a,b\n"1,5","say ""hi"""\r\n"x\ny",2\n\n')).toEqual([
      ["a", "b"],
      ["1,5", 'say "hi"'],
      ["x\ny", "2"],
    ]);
    expect(parseCsv("a;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
  });

  it("cleans numbers and pairs", () => {
    expect(cleanNumber("$1,234.50", false)).toBe("1234.5");
    expect(cleanNumber("0.00100000BTC", false)).toBe("0.001");
    expect(cleanNumber("1.234,5", true)).toBe("1234.5");
    expect(cleanNumber("abc", false)).toBeNull();
    expect(splitPair("BTCUSDT")).toEqual({ base: "BTC", quote: "USDT" });
    expect(splitPair("eth/usd")).toEqual({ base: "ETH", quote: "USD" });
    expect(splitPair("XXBTZUSD")).toEqual({ base: "BTC", quote: "USD" });
    expect(splitPair("BNBBTC")).toEqual({ base: "BNB", quote: "BTC" });
  });
});

describe("exchange exports", () => {
  it("Binance spot history: Executed is the coin amount, fees in the coin are valued, BNB fees are left out", () => {
    const r = ok(
      [
        "Date(UTC),Pair,Side,Price,Executed,Amount,Fee",
        "2026-01-02 10:00:00,BTCUSDT,BUY,40000,0.01000000BTC,400USDT,0.00001000BTC",
        "2026-02-02 10:00:00,BTCUSDT,BUY,50000,0.01000000BTC,500USDT,0.5BNB",
        "2026-03-02 10:00:00,BTCUSDT,SELL,60000,0.00500000BTC,300USDT,0.3USDT",
        "2026-03-03 10:00:00,ETHBTC,BUY,0.05,1ETH,0.05BTC,0.001ETH",
      ].join("\n"),
    );
    expect(r.trades).toHaveLength(3);
    expect(r.skipped["not-usd"]).toBe(1);
    expect(r.feesLeftOut).toBe(1);
    expect(r.trades[0]).toMatchObject({ asset: "BTC", side: "buy", amount: "0.01", price: "40000", feeUsd: "0.4" });
    const [btc] = summarizeTrades(r.trades);
    // 0.01 × 40,000 + 0.01 × 50,000 + 0.40 fee = 900.40 for 0.02 BTC.
    expect(btc).toMatchObject({ asset: "BTC", buys: 2, sells: 1, bought: "0.02", sold: "0.005", cost: "900.4" });
    expect(btc!.averageBuy).toBe("45020");
  });

  it("Coinbase: dollar prices with $ and thousands, Send/Receive rows are not trades", () => {
    const r = ok(
      [
        "You can use this transaction report to inform your likely tax obligations.",
        "",
        "Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes",
        '2026-01-05T10:00:00Z,Buy,ETH,0.5,USD,"$2,000.00",$1000.00,$1010.00,$10.00,Bought',
        "2026-01-06T10:00:00Z,Send,ETH,0.1,USD,$2100,,,,Sent to wallet",
        "2026-01-07T10:00:00Z,Advanced Trade Buy,ETH,0.5,USD,$3000,$1500,$1500,$0,",
      ].join("\n"),
    );
    expect(r.trades.map((t) => [t.side, t.amount, t.price, t.feeUsd])).toEqual([
      ["buy", "0.5", "2000", "10"],
      ["buy", "0.5", "3000", null],
    ]);
    expect(r.skipped["not-trade"]).toBe(1);
    expect(summarizeTrades(r.trades)[0]).toMatchObject({ asset: "ETH", cost: "2510", averageBuy: "2510" });
  });

  it("Kraken trades: pair names and cost as the total", () => {
    const r = ok(
      [
        "txid,ordertxid,pair,time,type,ordertype,price,cost,fee,vol,margin,misc,ledgers",
        "T1,O1,XXBTZUSD,2026-01-01 00:00:00,buy,limit,30000.0,300.0,0.6,0.01,0,,L1",
      ].join("\n"),
    );
    expect(r.trades[0]).toMatchObject({ asset: "BTC", side: "buy", amount: "0.01", price: "30000", feeUsd: "0.6" });
  });

  it("a simple sheet, with semicolons and decimal commas; a price from the total when there is none", () => {
    const r = ok(["asset;side;amount;total;date", "SOL;buy;2,5;250;2026-01-01"].join("\n"));
    expect(r.trades[0]).toMatchObject({ asset: "SOL", amount: "2.5", price: "100", date: "2026-01-01" });
  });

  it("says why a file can't be used, and never reads one that holds a recovery phrase", () => {
    expect(importTrades("")).toEqual({ ok: false, error: "empty" });
    expect(importTrades("name,city\nA,B")).toEqual({ ok: false, error: "no-columns" });
    expect(importTrades("asset,side,amount,price\nBTC,deposit,1,2")).toEqual({ ok: false, error: "no-trades" });
    const phrase = "abandon ".repeat(11) + "about";
    expect(importTrades(`asset,side,amount,price\nBTC,buy,1,2\n"${phrase}",,,`)).toEqual({
      ok: false,
      error: "secret",
    });
    expect(importTrades("asset,private key,amount,price\nBTC,x,1,2")).toEqual({ ok: false, error: "secret" });
    expect(importTrades("x".repeat(1_000_001))).toEqual({ ok: false, error: "too-large" });
  });
});

describe("using the buys", () => {
  const trades = ok(
    [
      "asset,side,amount,price,fee",
      ...Array.from({ length: 12 }, (_, i) => `BNB,buy,1,${300 + i * 10},1`),
      "BNB,sell,2,500,0",
    ].join("\n"),
  ).trades;

  it("fills the Profit Calculator: each buy, or one combined row past its limit (same cost)", () => {
    const few = buyRows(trades.slice(0, 3), "BNB", 10);
    expect(few).toEqual({
      rows: [
        { amount: "1", price: "300" },
        { amount: "1", price: "310" },
        { amount: "1", price: "320" },
      ],
      feesUsd: "3",
      combined: false,
      sells: 0,
    });
    const many = buyRows(trades, "BNB", 10);
    expect(many.combined).toBe(true);
    expect(many.sells).toBe(1);
    // 12 buys at 300…410: average 355.
    expect(many.rows).toEqual([{ amount: "12", price: "355" }]);
    expect(many.feesUsd).toBe("12");
  });

  it("keeps saved buy prices only when every number is valid", () => {
    const assets = summarizeTrades(trades);
    const saved = parseSavedBuyPrices(JSON.stringify({ v: 1, importedAt: 5, assets }));
    expect(saved?.assets[0]).toMatchObject({ asset: "BNB", bought: "12", averageBuy: "356" });
    expect(
      parseSavedBuyPrices(JSON.stringify({ v: 1, importedAt: 5, assets: [{ ...assets[0], cost: "=HYPERLINK()" }] }))
        ?.assets,
    ).toEqual([]);
    expect(parseSavedBuyPrices("not json")).toBeNull();
  });

  it("compares today's price with the average buy", () => {
    expect(versusBuy("100", 2, 300)).toEqual({ percent: 0.5, usd: 100 });
    expect(versusBuy("0", 2, 300)).toBeNull();
  });
});
