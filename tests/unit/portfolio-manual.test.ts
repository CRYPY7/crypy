import { describe, expect, it } from "vitest";
import {
  MAX_MANUAL_ENTRIES,
  checkManualEntry,
  manualTotal,
  parseManualEntries,
  serializeManualEntries,
} from "@/lib/portfolio/manual";

const input = (over: Partial<{ place: string; symbol: string; amount: string; value: string }> = {}) => ({
  place: "Binance",
  symbol: "btc",
  amount: "0,5",
  value: "30000",
  ...over,
});

describe("manual portfolio entries (F-090)", () => {
  it("cleans and accepts a normal entry (comma decimals, symbol upper case)", () => {
    expect(checkManualEntry(input(), 0)).toEqual({
      ok: true,
      entry: { place: "Binance", symbol: "BTC", amount: "0.5", valueUsd: 30000 },
    });
    expect(checkManualEntry(input({ value: "" }), 0)).toMatchObject({ ok: true, entry: { valueUsd: null } });
  });

  it("names each bad field and the limit", () => {
    expect(checkManualEntry(input({ place: " " }), 0)).toEqual({ ok: false, error: "place" });
    expect(checkManualEntry(input({ symbol: "" }), 0)).toEqual({ ok: false, error: "symbol" });
    expect(checkManualEntry(input({ amount: "-1" }), 0)).toEqual({ ok: false, error: "amount" });
    expect(checkManualEntry(input({ amount: "1e9" }), 0)).toEqual({ ok: false, error: "amount" });
    expect(checkManualEntry(input({ value: "12.345" }), 0)).toEqual({ ok: false, error: "value" });
    expect(checkManualEntry(input(), MAX_MANUAL_ENTRIES)).toEqual({ ok: false, error: "full" });
  });

  it("refuses anything that looks like a private key or recovery phrase", () => {
    expect(checkManualEntry(input({ place: "a".repeat(64) }), 0)).toEqual({ ok: false, error: "secret" });
    expect(checkManualEntry(input({ place: "word ".repeat(12) }), 0)).toEqual({ ok: false, error: "secret" });
    // A wallet address in the place name is not a secret.
    expect(checkManualEntry(input({ place: "0x" + "ab".repeat(20) }), 0)).toMatchObject({ ok: true });
  });

  it("round-trips through storage and drops malformed entries", () => {
    const good = { id: "m1", place: "Kraken", symbol: "ETH", amount: "2", valueUsd: 6000, updatedAt: 5 };
    const text = serializeManualEntries([good]);
    expect(parseManualEntries(text)).toEqual([good]);
    const mixed = JSON.stringify({ v: 1, entries: [good, { id: "<x>", place: "A" }, { id: "m2", place: "B" }, null] });
    expect(parseManualEntries(mixed)).toEqual([good]);
    expect(parseManualEntries("{bad")).toEqual([]);
    expect(parseManualEntries(JSON.stringify({ v: 2, entries: [good] }))).toEqual([]);
  });

  it("totals only the values entered and counts entries without one", () => {
    const e = (valueUsd: number | null) => ({ id: "m", place: "P", symbol: "X", amount: "1", valueUsd, updatedAt: 0 });
    expect(manualTotal([e(10), e(null), e(2.5)])).toEqual({ totalUsd: 12.5, withoutValue: 1 });
  });
});
