/**
 * F-095 Portfolio history with fixed answers (no network): which days are shown, valuing a day, adding wallets and
 * networks, and one wallet's history from balances at each day's close and that day's prices.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { change, dayFlow, flowKind, historyDays, netFlow, sumSeries, valueDay, valueOf } from "@/lib/portfolio/history";

vi.mock("server-only", () => ({}));

const WALLET = "0x" + "a".repeat(40);
const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const SOLD = "0x" + "5".repeat(40);
const SPAM = "0x" + "6".repeat(40);
const E18 = 10n ** 18n;
const NOW = Date.parse("2026-12-07T12:00:00Z");
const blockOf = (day: string) => BigInt(Date.parse(`${day}T00:00:00Z`) / 1000);
const reads = {
  balances: [] as { tokens: string[]; block: bigint }[],
  moved: 0,
  priced: [] as { address: string; decimals: number | null }[],
};

vi.mock("@/server/chains/registry", () => ({
  registry: {
    adapters: [
      {
        family: "evm",
        getDayCloseBlock: async (_c: unknown, day: string) => blockOf(day),
        getTokensMovedSince: async () => {
          reads.moved++;
          return {
            tokens: [
              { address: SOLD, decimals: 18 },
              { address: SPAM, decimals: 18 },
            ],
            complete: true,
          };
        },
        getBalancesAtBlock: async (_c: unknown, _w: string, tokens: string[], block: bigint) => {
          reads.balances.push({ tokens, block });
          const day = new Date(Number(block) * 1000).toISOString().slice(0, 10);
          const map = new Map<string, bigint>([[CAKE, 100n * E18]]);
          // SOLD was held until 2026-12-04, then sold.
          if (day <= "2026-12-04") map.set(SOLD, 10n * E18);
          map.set(SPAM, 1_000_000n * E18);
          return { native: 2n * E18, tokens: map };
        },
        getPricesAtBlock: async (_c: unknown, tokens: { address: string; decimals: number | null }[]) => (
          reads.priced.push(...tokens),
          {
            native: { usd: 500, source: "test" },
            tokens: new Map<string, { usd: number; source: string }>(
              tokens.flatMap((t): [string, { usd: number; source: string }][] =>
                t.address === CAKE
                  ? [[t.address, { usd: 2, source: "test" }]]
                  : t.address === SOLD
                    ? [[t.address, { usd: 3, source: "test" }]]
                    : [],
              ),
            ),
          }
        ),
      },
    ],
  },
}));
vi.mock("@/server/heavy/queue", () => ({ runHeavy: <T>(fn: () => Promise<T>) => fn() }));

process.env.PGLITE_DIR = "memory";
const { resetDb } = await import("@/server/db/client");
const { walletHistory, resetHistoryCache } = await import("@/server/services/portfolio-history");

describe("history days and values", () => {
  it("7 and 30 daily points; a year in 53 weekly points ending yesterday", () => {
    expect(historyDays("7d", NOW)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(historyDays("30d", NOW)).toHaveLength(30);
    const year = historyDays("1y", NOW);
    expect(year).toHaveLength(53);
    expect(year.at(-1)).toBe("2026-12-06");
    expect(year.at(-2)).toBe("2026-11-29");
  });

  it("values a day: priced holdings add up, unpriced ones are counted apart, no prices = no value", () => {
    expect(valueOf(15n * 10n ** 17n, 18, 2)).toBeCloseTo(3, 9);
    expect(valueOf(1_500_000n, 6, 1)).toBeCloseTo(1.5, 9);
    const balances = new Map([
      ["native", 2n * E18],
      [CAKE, 100n * E18],
      [SPAM, 5n],
    ]);
    const prices = new Map([
      ["native", { usd: 500 }],
      [CAKE, { usd: 2 }],
      [SPAM, { usd: null }],
    ]);
    const v = valueDay(balances, () => 18, prices);
    expect(v.usd).toBeCloseTo(1200, 6);
    expect(v.unpriced).toBe(1);
    expect(v.parts.map((p) => p.token)).toEqual(["native", CAKE]);
    expect(valueDay(balances, () => 18, undefined)).toEqual({ usd: null, unpriced: 0, parts: [] });
  });

  it("adds series by day; a day missing anywhere is not a partial total", () => {
    const a = [
      { day: "2026-12-05", usd: 10, unpriced: 0 },
      { day: "2026-12-06", usd: 20, unpriced: 1 },
    ];
    const b = [
      { day: "2026-12-05", usd: null, unpriced: 0 },
      { day: "2026-12-06", usd: 5, unpriced: 0 },
    ];
    expect(sumSeries([a, b])).toEqual([
      { day: "2026-12-05", usd: null, unpriced: 0, flowUsd: null },
      { day: "2026-12-06", usd: 25, unpriced: 1, flowUsd: null },
    ]);
    expect(change(a)).toEqual({ usd: 10, percent: 1 });
    expect(change([a[0]!])).toBeNull();
  });
});

describe("deposits and withdrawals", () => {
  it("a day's flow counts changes in amounts at that day's prices, never price moves", () => {
    const prices = new Map([
      ["native", { usd: 500 }],
      [CAKE, { usd: 2 }],
    ]);
    const before = new Map([["native", 1n * E18]]);
    // The coin price doubled overnight but nothing moved: no flow.
    expect(dayFlow(before, new Map([["native", 1n * E18]]), () => 18, prices)).toBe(0);
    // 1,000 CAKE arrived ($2,000) and 0.5 of the coin left ($250).
    const after = new Map([
      ["native", E18 / 2n],
      [CAKE, 1000n * E18],
    ]);
    expect(dayFlow(before, after, () => 18, prices)).toBeCloseTo(1750, 6);
    expect(dayFlow(before, after, () => 18, undefined)).toBeNull();
  });

  it("marks a jump as a deposit only when the moved value is large against the day before", () => {
    expect(flowKind({ day: "d", usd: 1000, unpriced: 0, flowUsd: 900 }, 100)).toBe("deposit");
    expect(flowKind({ day: "d", usd: 50, unpriced: 0, flowUsd: -950 }, 1000)).toBe("withdrawal");
    expect(flowKind({ day: "d", usd: 1010, unpriced: 0, flowUsd: 15 }, 1000)).toBeNull();
    expect(flowKind({ day: "d", usd: 12, unpriced: 0, flowUsd: 5 }, 0)).toBeNull();
    expect(
      netFlow([
        { day: "a", usd: 100, unpriced: 0, flowUsd: 50 },
        { day: "b", usd: 1000, unpriced: 0, flowUsd: 900 },
      ]),
    ).toBe(900);
  });
});

describe("one wallet's history", () => {
  afterAll(() => {
    resetHistoryCache();
    return resetDb();
  });

  it("reads balances at each day's close, counts sold tokens on the days held, and values them", async () => {
    const answer = await walletHistory("bsc", WALLET, "7d", [{ address: CAKE, decimals: 18 }], NOW);
    if (answer.status !== "ok") throw new Error(answer.status);
    expect(reads.moved).toBe(1);
    expect(reads.balances).toHaveLength(7);
    expect(reads.balances[0]!.tokens.sort()).toEqual([CAKE, SOLD, SPAM].sort());
    // Coin 2 × $500 + CAKE 100 × $2 = $1,200, plus SOLD 10 × $3 while held; the spam token has no price.
    const byDay = Object.fromEntries(answer.points.map((p) => [p.day, p.usd]));
    expect(byDay["2026-12-04"]).toBeCloseTo(1230, 6);
    expect(byDay["2026-12-05"]).toBeCloseTo(1200, 6);
    expect(answer.points.every((p) => p.unpriced === 1)).toBe(true);
    expect(answer.pending).toBe(false);
    expect(answer.partial).toBe(false);
    expect(answer.parts.map((p) => p.token)).toEqual(["native", CAKE]);

    // Asked again within 15 minutes: the saved answer, no new reads.
    await walletHistory("bsc", WALLET, "7d", [{ address: CAKE, decimals: 18 }], NOW);
    expect(reads.balances).toHaveLength(7);
  });

  it("shared daily prices never use decimals sent by the visitor; an answer is kept per decimals sent", async () => {
    // Prices saved for everyone were read with decimals from the chain (null = the price method reads them).
    expect(reads.priced.length).toBeGreaterThan(0);
    expect(reads.priced.every((t) => t.decimals === null)).toBe(true);
    // The same wallet and token with other (wrong) decimals is not answered from the first visitor's saved answer.
    const first = await walletHistory("bsc", WALLET, "7d", [{ address: CAKE, decimals: 18 }], NOW);
    const before = reads.balances.length;
    const other = await walletHistory("bsc", WALLET, "7d", [{ address: CAKE, decimals: 6 }], NOW);
    if (first.status !== "ok" || other.status !== "ok") throw new Error("not ok");
    expect(other.points.at(-1)!.usd).not.toBeCloseTo(first.points.at(-1)!.usd!, 0);
    // Raw balances don't depend on decimals: the saved days are reused, nothing is read again.
    expect(reads.balances.length).toBe(before);
  });

  it("past days are saved: read once, then reused; a newly followed token is read on its own", async () => {
    resetHistoryCache();
    const before = reads.balances.length;
    await walletHistory("bsc", WALLET, "7d", [{ address: CAKE, decimals: 18 }], NOW);
    expect(reads.balances.length).toBe(before);
    const NEW = "0x" + "7".repeat(40);
    resetHistoryCache();
    await walletHistory(
      "bsc",
      WALLET,
      "7d",
      [
        { address: CAKE, decimals: 18 },
        { address: NEW, decimals: 18 },
      ],
      NOW,
    );
    const added = reads.balances.slice(before);
    expect(added).toHaveLength(7);
    expect(added.every((r) => r.tokens.length === 1 && r.tokens[0] === NEW)).toBe(true);
  });

  it("reads a part of the range, newest days first", async () => {
    resetHistoryCache();
    const answer = await walletHistory("bsc", WALLET, "30d", [{ address: CAKE, decimals: 18 }], NOW, {
      offset: 0,
      count: 7,
    });
    if (answer.status !== "ok") throw new Error(answer.status);
    expect(answer.totalDays).toBe(30);
    expect(answer.offset).toBe(0);
    expect(answer.points.map((p) => p.day)).toEqual(historyDays("7d", NOW));
    const older = await walletHistory("bsc", WALLET, "30d", [{ address: CAKE, decimals: 18 }], NOW, {
      offset: 7,
      count: 7,
    });
    if (older.status !== "ok") throw new Error(older.status);
    expect(older.points.at(-1)!.day).toBe("2026-11-29");
    expect(older.points).toHaveLength(7);
  });

  it("unknown networks say so", async () => {
    expect(await walletHistory("nope", WALLET, "7d", [], NOW)).toEqual({ status: "unsupported" });
  });
});
