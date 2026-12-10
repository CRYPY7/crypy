import { describe, expect, it } from "vitest";
import {
  type StatementInput,
  type StatementMovement,
  type StatementSentTx,
  buildStatement,
} from "@/lib/statement/compute";
import { isZeroRow } from "@/lib/statement/view";
import { parseAnkrSentTx } from "@/server/chains/evm/ankr-index";
import { AlchemyBusyError } from "@/server/chains/evm/alchemy-pace";
import { BudgetExhaustedError } from "@/server/chains/evm/providers";
import {
  feeOf,
  findGapBlocks,
  listKnowsAll,
  parseBackupRow,
  parseIndexRow,
  receiptOf,
  withRetries,
} from "@/server/chains/evm/statement";
import { problemOf } from "@/server/wallet-statement/make";

const ME = `0x${"a".repeat(40)}`;
const OTHER = `0x${"b".repeat(40)}`;
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const move = (n: number, over: Partial<StatementMovement> = {}): StatementMovement => ({
  id: `${hash(n)}:${over.internal ? "internal" : "external"}`,
  hash: hash(n),
  block: n,
  time: n,
  order: null,
  direction: "in",
  from: OTHER,
  to: ME,
  raw: 100n,
  internal: false,
  ...over,
});
const tx = (n: number, over: Partial<StatementSentTx> = {}): StatementSentTx => ({
  hash: hash(n),
  block: n,
  time: n,
  txIndex: 0,
  fee: 3n,
  failed: false,
  to: OTHER,
  ...over,
});
const input = (over: Partial<StatementInput>): StatementInput => ({
  native: true,
  movements: [],
  sent: [],
  opening: 1_000n,
  closing: 1_000n,
  movementsComplete: true,
  missingTxs: 0,
  ...over,
});

describe("wallet statement calculation", () => {
  it("adds up a coin statement with fees, keeping huge amounts exact", () => {
    const big = 123_456_789_012_345_678_901_234_567n;
    const s = buildStatement(
      input({
        movements: [move(1, { raw: big }), move(2, { direction: "out", from: ME, to: OTHER, raw: 40n })],
        sent: [tx(2)],
        closing: 1_000n + big - 43n,
      }),
    );
    expect(s.status).toBe("matches");
    expect(s.rows.map((r) => [r.kind, r.in, r.out, r.fee])).toEqual([
      ["received", big, 0n, null],
      ["sent", 0n, 40n, 3n],
    ]);
    expect(s.rows.at(-1)!.balance).toBe(s.closing);
    expect([s.totalIn, s.totalOut, s.fees]).toEqual([big, 40n, 3n]);
  });

  it("lists failed and fee-only transactions, and never counts a failed transaction's amount", () => {
    const s = buildStatement(
      input({
        movements: [move(5, { direction: "out", from: ME, to: OTHER, raw: 500n })],
        sent: [tx(5, { failed: true }), tx(6)],
        closing: 994n,
      }),
    );
    expect(s.status).toBe("matches");
    expect(s.rows.map((r) => r.kind)).toEqual(["failed", "fee"]);
    expect(s.totalOut).toBe(0n);
  });

  it("shows the fee of a transaction that carried no coin, instead of hiding it as a zero transfer", () => {
    const s = buildStatement(
      input({
        movements: [move(1, { direction: "out", from: ME, to: OTHER, raw: 0n }), move(2, { raw: 0n })],
        sent: [tx(1)],
        closing: 997n,
      }),
    );
    expect(s.status).toBe("matches");
    expect(s.rows.map((r) => [r.kind, r.fee, isZeroRow(r)])).toEqual([
      ["fee", 3n, false],
      ["received", null, true],
    ]);
  });

  it("counts one fee for a transaction with several movements", () => {
    const s = buildStatement(
      input({
        movements: [
          move(7, { internal: true, raw: 50n }),
          move(7, { direction: "out", from: ME, to: OTHER, raw: 20n }),
        ],
        sent: [tx(7)],
        closing: 1_027n,
      }),
    );
    expect(s.status).toBe("matches");
    expect(s.rows.map((r) => r.fee)).toEqual([3n, null]);
  });

  it("shows fees in a token statement without taking them from the token", () => {
    const s = buildStatement(
      input({
        native: false,
        movements: [move(1, { direction: "out", from: ME, to: OTHER, raw: 10n, order: 4 })],
        sent: [tx(1)],
        closing: 990n,
        missingTxs: 2,
      }),
    );
    expect(s.status).toBe("matches");
    expect(s.fees).toBe(3n);
    expect(s.rows).toHaveLength(1);
  });

  it("doesn't count a transfer to oneself as income or spending", () => {
    const s = buildStatement(
      input({ movements: [move(1, { direction: "self", from: ME })], sent: [tx(1)], closing: 997n }),
    );
    expect(s.status).toBe("matches");
    expect([s.totalIn, s.totalOut]).toEqual([0n, 0n]);
  });

  it("puts money received before money spent in the same block", () => {
    const s = buildStatement(
      input({
        opening: 0n,
        movements: [
          move(1, { id: "out", hash: hash(1), block: 9, direction: "out", from: ME, to: OTHER, raw: 90n }),
          move(2, { id: "in", hash: hash(2), block: 9, raw: 100n }),
        ],
        sent: [tx(1, { block: 9, txIndex: 12 })],
        closing: 7n,
      }),
    );
    expect(s.rows.map((r) => r.balance)).toEqual([100n, 7n]);
  });

  it("reports what transfers don't explain instead of hiding it", () => {
    const s = buildStatement(input({ native: false, closing: 1_005n }));
    expect([s.status, s.unexplained]).toEqual(["difference", 5n]);
  });

  it("says incomplete for a cut list, an unread fee or a missing transaction", () => {
    expect(buildStatement(input({ movementsComplete: false })).status).toBe("incomplete");
    expect(buildStatement(input({ missingTxs: 1 })).status).toBe("incomplete");
    const s = buildStatement(input({ sent: [tx(1, { fee: null })] }));
    expect([s.status, s.feesUnread]).toEqual(["incomplete", 1]);
  });

  it("never assumes zero for a balance it couldn't read", () => {
    const s = buildStatement(input({ opening: null, movements: [move(1)] }));
    expect([s.status, s.unexplained, s.rows[0]!.balance]).toEqual(["unavailable", null, null]);
    expect(buildStatement(input({ closing: null })).status).toBe("unavailable");
  });
});

describe("wallet statement reading", () => {
  it("asks a refused index page again, but not when the day's budget is used up", async () => {
    let calls = 0;
    const flaky = (failures: number, error: Error) => async () => {
      calls++;
      if (calls <= failures) throw error;
      return "page";
    };
    await expect(withRetries(flaky(2, new Error("503")), undefined, [0, 0])).resolves.toBe("page");
    expect(calls).toBe(3);
    calls = 0;
    await expect(withRetries(flaky(9, new Error("503")), undefined, [0, 0])).rejects.toThrow("503");
    expect(calls).toBe(3);
    calls = 0;
    await expect(withRetries(flaky(9, new BudgetExhaustedError("x")), undefined, [0, 0])).rejects.toThrow();
    expect(calls).toBe(1);
  });

  it("reads a backup row and refuses a malformed or foreign one", () => {
    const row = { block: "12", time: "34", hash: hash(1), from: OTHER, to: ME, logIndex: "5", value: "100" };
    expect(parseBackupRow(row, ME)).toMatchObject({ block: 12, time: 34, order: 5, direction: "in", raw: 100n });
    expect(parseBackupRow({ ...row, from: ME, to: OTHER }, ME)).toMatchObject({ direction: "out" });
    expect(parseBackupRow({ ...row, from: ME }, ME)).toMatchObject({ direction: "self" });
    for (const bad of [
      { value: "1.5" },
      { value: "" },
      { logIndex: "" },
      { hash: "0x1" },
      { to: OTHER },
      { block: "" },
    ])
      expect(parseBackupRow({ ...row, ...bad }, ME)).toBeNull();
  });

  it("says why a statement couldn't be read", () => {
    expect(problemOf(new BudgetExhaustedError("x"))).toBe("budget");
    expect(problemOf(new AlchemyBusyError())).toBe("no-data");
    expect(problemOf(new Error("Transfers provider responded 503"))).toBe("no-data");
    expect(problemOf(new DOMException("slow", "TimeoutError"))).toBe("no-data");
    expect(problemOf(new TypeError("fetch failed"))).toBe("no-data");
    expect(problemOf(new TypeError("x is not a function"))).toBe("error");
  });

  const raw = {
    blockNum: "0x10",
    hash: hash(1),
    uniqueId: `${hash(1)}:log:57`,
    from: OTHER,
    to: ME,
    category: "erc20",
    rawContract: { value: "0x64" },
    metadata: { blockTimestamp: "2026-12-01T00:00:00.000Z" },
  };
  it("reads a transfer of the index exactly", () => {
    expect(parseIndexRow(raw, ME)).toMatchObject({
      block: 16,
      raw: 100n,
      direction: "in",
      order: 57,
      time: 1_796_083_200,
    });
  });
  it("refuses rows with a missing amount, a wrong address or someone else's transfer", () => {
    expect(parseIndexRow({ ...raw, rawContract: { value: null } }, ME)).toBeNull();
    expect(parseIndexRow({ ...raw, from: "0x1" }, ME)).toBeNull();
    expect(parseIndexRow({ ...raw, to: OTHER }, ME)).toBeNull();
    expect(parseIndexRow(null, ME)).toBeNull();
  });
  it("includes the extra parts of a fee", () => {
    expect(feeOf({ gasUsed: "0x10", effectiveGasPrice: "0x2" })).toBe(32n);
    expect(feeOf({ gasUsed: "0x10", effectiveGasPrice: "0x2", l1Fee: "0x5" })).toBe(37n);
    expect(feeOf({ gasUsed: "0x10", effectiveGasPrice: "0x2", blobGasUsed: "0x2", blobGasPrice: "0x3" })).toBe(38n);
    expect(feeOf({ gasUsed: "0x10" })).toBeNull();
  });
  it("takes a list as complete only when there is one", () => {
    expect(listKnowsAll(0, 0)).toBe(false);
    expect(listKnowsAll(120, 120)).toBe(true);
    expect(listKnowsAll(120, 121)).toBe(false);
    expect(listKnowsAll(120, null)).toBe(false);
  });
  it("asks the old-state node when the free nodes no longer have a receipt", async () => {
    const node = (answer: unknown) => ({ request: async () => answer }) as never;
    const down = { request: () => Promise.reject(new Error("down")) } as never;
    expect(await receiptOf([node(null), node({ from: ME })], hash(1))).toEqual({ from: ME });
    expect(await receiptOf([down, node({ from: ME })], hash(1))).toEqual({ from: ME });
    expect(await receiptOf([node(null), down], hash(1))).toBeNull();
  });
  it("finds every block with unlisted transactions", async () => {
    const steps = [105, 105, 400, 999];
    let reads = 0;
    const found = await findGapBlocks(101, 1_000, 4, async (b) => {
      reads++;
      return steps.filter((s) => s <= b).length;
    });
    expect(found).toEqual([
      { block: 105, count: 2 },
      { block: 400, count: 1 },
      { block: 999, count: 1 },
    ]);
    expect(reads).toBeLessThan(35);
    expect(await findGapBlocks(101, 1_000, 0, async () => 0)).toEqual([]);
  });
  it("reads Ankr's list: only the wallet's own transactions, with failures and exact fees", () => {
    const row = {
      hash: hash(9),
      from: ME,
      to: OTHER,
      value: "0x7",
      status: "0x0",
      blockNumber: "0x20",
      timestamp: "0x64",
      transactionIndex: "0x3",
      gasUsed: "0x10",
      gasPrice: "0x2",
      type: "0x2",
    };
    expect(parseAnkrSentTx(row, ME)).toEqual({
      hash: hash(9),
      block: 32,
      time: 100,
      txIndex: 3,
      to: OTHER,
      value: 7n,
      failed: true,
      fee: 32n,
    });
    // A blob transaction's fee has a part the list doesn't show: its receipt is read instead.
    expect(parseAnkrSentTx({ ...row, type: "0x3" }, ME)?.fee).toBeNull();
    expect(parseAnkrSentTx({ ...row, from: OTHER }, ME)).toBeNull();
    expect(parseAnkrSentTx({ ...row, status: undefined }, ME)).toBeNull();
  });
});
