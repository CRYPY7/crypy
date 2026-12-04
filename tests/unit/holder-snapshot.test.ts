import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ZERO, applyTransfers, rankHolders, shareOf, summarize, unlockCredits } from "@/lib/holder-snapshot/replay";
import { LIMITS } from "@/lib/plans/plans";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const C = "0x" + "c".repeat(40);
const TOKEN = "0x" + "1".repeat(40);

describe("holder snapshot replay", () => {
  it("replays mints, transfers and burns into balances", () => {
    const balances = new Map<string, bigint>();
    applyTransfers(balances, [
      { from: ZERO, to: A, value: 1_000n },
      { from: A, to: B, value: 300n },
      { from: B, to: C, value: 0n },
      { from: A, to: ZERO, value: 200n },
    ]);
    expect(balances.get(A)).toBe(500n);
    expect(balances.get(B)).toBe(300n);
    expect(balances.has(ZERO)).toBe(false);
    expect(balances.has(C)).toBe(false);
  });

  it("ranks positive balances largest first with a stable order for ties", () => {
    const ranked = rankHolders(
      new Map([
        [C, 5n],
        [A, 5n],
        [B, 9n],
        ["0x" + "d".repeat(40), 0n],
      ]),
    );
    expect(ranked.map((r) => r.address)).toEqual([B, A, C]);
  });

  it("works out shares and the summary from exact amounts", () => {
    expect(shareOf(1n, 3n)).toBeCloseTo(1 / 3, 8);
    expect(shareOf(1n, null)).toBeNull();
    expect(shareOf(1n, 0n)).toBeNull();
    const rows = Array.from({ length: 60 }, (_, i) => ({ balance: "10", corrected: i === 3 }));
    const summary = summarize(rows, 1_000n, 60);
    expect(summary).toMatchObject({ holders: 60, held: "600", totalSupply: "1000", corrected: 1, verified: 60 });
    expect(summary.top10).toBeCloseTo(0.1, 8);
    expect(summary.top50).toBeCloseTo(0.5, 8);
  });

  it("charges 1 scan credit per 100 holders, at least 1", () => {
    expect(unlockCredits(0)).toBe(1);
    expect(unlockCredits(1)).toBe(1);
    expect(unlockCredits(100)).toBe(1);
    expect(unlockCredits(101)).toBe(2);
    expect(unlockCredits(12_345)).toBe(124);
  });

  it("gives each plan its daily snapshots and only Pro the full lists", () => {
    expect(LIMITS.visitor.snapshotsPerDay).toBe(2);
    expect(LIMITS.free.snapshotsPerDay).toBe(5);
    expect(LIMITS.pro.snapshotsPerDay).toBe(10);
    expect(LIMITS.visitor.fullHolderLists).toBe(false);
    expect(LIMITS.free.fullHolderLists).toBe(false);
    expect(LIMITS.pro.fullHolderLists).toBe(true);
  });
});

describe("holder snapshot transfer parsing", () => {
  it("keeps well-formed transfers of the token and drops anything else", async () => {
    const { parseTransfer } = await import("@/server/holder-snapshot/service");
    const ok = { from: A.toUpperCase().replace("0X", "0x"), to: B, rawContract: { address: TOKEN, value: "0x0a" } };
    expect(parseTransfer(ok, TOKEN)).toEqual({ from: A, to: B, value: 10n });
    expect(parseTransfer({ ...ok, rawContract: { address: C, value: "0x0a" } }, TOKEN)).toBeNull();
    expect(parseTransfer({ ...ok, rawContract: { address: TOKEN, value: "10" } }, TOKEN)).toBeNull();
    expect(parseTransfer({ ...ok, to: null }, TOKEN)).toBeNull();
    expect(parseTransfer("x", TOKEN)).toBeNull();
  });
});
