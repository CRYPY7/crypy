/** F-125 large transfers: parsing untrusted transfer rows, ranking, plan pages and dollar values. */
import { describe, expect, it } from "vitest";
import {
  FREE_LARGE_TRANSFERS,
  MAX_LARGE_TRANSFERS,
  isMove,
  largeTransferPages,
  largestTransfers,
  parseTokenTransfer,
  usdValue,
} from "@/lib/security/large-transfers";

const TOKEN = "0x6982508145454ce325ddbe47a25d4ec3d2311933";
const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const ZERO = "0x" + "0".repeat(40);
const raw = (over: Record<string, unknown> = {}) => ({
  hash: "0x" + "1".repeat(64),
  blockNum: "0x10",
  from: A.toUpperCase().replace("0X", "0x"),
  to: B,
  rawContract: { address: TOKEN.toUpperCase().replace("0X", "0x"), value: "0x64" },
  metadata: { blockTimestamp: "2026-12-01T10:00:00.000Z" },
  ...over,
});
const row = (amount: string, block: number, from = A, to = B) => ({
  block,
  time: null,
  from,
  to,
  amount,
  tx: "0x" + block.toString(16).padStart(64, "0"),
});

describe("parseTokenTransfer", () => {
  it("reads a well-formed transfer of this token (addresses lower-cased, amount as a decimal string)", () => {
    expect(parseTokenTransfer(raw(), TOKEN)).toEqual({
      block: 16,
      time: Date.parse("2026-12-01T10:00:00.000Z") / 1000,
      from: A,
      to: B,
      amount: "100",
      tx: "0x" + "1".repeat(64),
    });
  });

  it("drops other tokens, zero amounts and malformed fields", () => {
    expect(parseTokenTransfer(raw({ rawContract: { address: A, value: "0x64" } }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ rawContract: { address: TOKEN, value: "0x0" } }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ rawContract: { address: TOKEN, value: "100" } }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ hash: "0x12" }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ to: "not an address" }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ blockNum: 16 }), TOKEN)).toBeNull();
    expect(parseTokenTransfer(null, TOKEN)).toBeNull();
    expect(parseTokenTransfer(raw({ metadata: { blockTimestamp: "soon" } }), TOKEN)?.time).toBeNull();
  });
});

describe("largestTransfers", () => {
  it("keeps moves between two addresses, biggest first, newest first on ties", () => {
    const list = largestTransfers([
      row("5", 1),
      row("900", 2, ZERO, A),
      row("50", 3),
      row("50", 4),
      row("70", 5, A, A),
      row("10", 6, B, ZERO),
    ]);
    expect(list.map((r) => [r.amount, r.block])).toEqual([
      ["50", 4],
      ["50", 3],
      ["5", 1],
    ]);
    expect(isMove({ from: A, to: B })).toBe(true);
  });

  it("compares as whole numbers, not text, and caps the list", () => {
    const many = Array.from({ length: 30 }, (_, i) => row(String(10n ** BigInt(i)), i));
    const list = largestTransfers(many);
    expect(list).toHaveLength(MAX_LARGE_TRANSFERS);
    expect(list[0]!.amount).toBe(String(10n ** 29n));
    expect(largestTransfers([row("9", 1), row("10", 2)])[0]!.amount).toBe("10");
  });
});

describe("plan pages and values", () => {
  it("free plans read one page, Pro three", () => {
    expect(largeTransferPages(FREE_LARGE_TRANSFERS)).toBe(1);
    expect(largeTransferPages(MAX_LARGE_TRANSFERS)).toBe(3);
  });

  it("dollar values from today's price; none without a price", () => {
    expect(usdValue("2500000000000000000", 18, 2)).toBeCloseTo(5, 9);
    expect(usdValue("1500000", 6, 1)).toBeCloseTo(1.5, 9);
    expect(usdValue("15", 0, 3)).toBe(45);
    expect(usdValue("1", 18, null)).toBeNull();
    expect(usdValue("1", 18, 0)).toBeNull();
    expect(usdValue("1", 18, Number.NaN)).toBeNull();
  });
});
