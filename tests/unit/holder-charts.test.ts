import { describe, expect, it } from "vitest";
import { HolderGrowth, dayOf, distribution, thin } from "@/lib/holder-snapshot/charts";
import { ZERO, applyTransfers } from "@/lib/holder-snapshot/replay";

const A = "0x00000000000000000000000000000000000000a1";
const B = "0x00000000000000000000000000000000000000b2";
const C = "0x00000000000000000000000000000000000000c3";

/** Holder charts (F-066, F-067): from the snapshot's own replay, no extra reads. */
describe("holder distribution", () => {
  it("groups holders by their share of the supply and adds up each group's share", () => {
    const supply = 1_000_000n;
    const rows = [
      { balance: "500000" },
      { balance: "20000" },
      { balance: "5000" },
      { balance: "50" },
      { balance: "5" },
    ];
    const d = distribution(rows, supply);
    expect(d.map((b) => [b.id, b.holders])).toEqual([
      ["over1", 2],
      ["over01", 1],
      ["over001", 0],
      ["over0001", 1],
      ["rest", 1],
    ]);
    expect(d[0]!.share).toBeCloseTo(0.52);
    expect(d.reduce((n, b) => n + b.holders, 0)).toBe(rows.length);
  });

  it("uses the held total when the supply is unknown", () => {
    const d = distribution([{ balance: "3" }, { balance: "1" }], null);
    expect(d[0]).toEqual({ id: "over1", holders: 2, share: 1 });
    expect(distribution([], null).every((b) => b.holders === 0 && b.share === null)).toBe(true);
  });
});

describe("holder growth", () => {
  const t = (from: string, to: string, value: bigint, day: string | null) => ({ from, to, value, day });

  it("counts holders at the end of each day, in the same pass as the balances", () => {
    const balances = new Map<string, bigint>();
    const g = new HolderGrowth(balances);
    g.apply([t(ZERO, A, 100n, "2026-01-01"), t(A, B, 40n, "2026-01-01")]);
    g.apply([t(A, C, 60n, "2026-01-02"), t(B, ZERO, 40n, "2026-01-03")]);
    expect(g.series()).toEqual([
      { day: "2026-01-01", holders: 2 },
      { day: "2026-01-02", holders: 2 },
      { day: "2026-01-03", holders: 1 },
    ]);
    // The balances are exactly what the plain replay gives.
    const plain = new Map<string, bigint>();
    applyTransfers(plain, [
      { from: ZERO, to: A, value: 100n },
      { from: A, to: B, value: 40n },
      { from: A, to: C, value: 60n },
      { from: B, to: ZERO, value: 40n },
    ]);
    expect(balances).toEqual(plain);
  });

  it("ignores zero transfers and keeps going without a day", () => {
    const g = new HolderGrowth(new Map());
    g.apply([t(ZERO, A, 0n, "2026-02-01"), t(ZERO, B, 5n, null)]);
    expect(g.series()).toEqual([{ day: "2026-02-01", holders: 1 }]);
  });

  it("thins long series evenly, keeping the first and last days", () => {
    const points = Array.from({ length: 1000 }, (_, i) => i);
    const out = thin(points, 180);
    expect(out).toHaveLength(180);
    expect(out[0]).toBe(0);
    expect(out[179]).toBe(999);
    expect(thin([1, 2, 3], 180)).toEqual([1, 2, 3]);
  });

  it("reads the day from the history's time only when it looks like one", () => {
    expect(dayOf("2026-03-04T05:06:07.000Z")).toBe("2026-03-04");
    expect(dayOf("yesterday")).toBeNull();
    expect(dayOf(17)).toBeNull();
  });
});
