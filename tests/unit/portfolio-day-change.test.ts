import { describe, expect, it } from "vitest";
import type { WalletOverview } from "@/lib/portfolio/combine";
import { combinePortfolio } from "@/lib/portfolio/combine";
import { arrangeHoldings, changeTokens, dayChange, quoteChange } from "@/lib/portfolio/day-change";
import { laterParts, niceMax } from "@/lib/portfolio/history";

const USDT = "0x55d398326f99059ff775485246999027b3197955";
const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const DUST = "0x1111111111111111111111111111111111111111";
const SPAM = "0x2222222222222222222222222222222222222222";

const amount = (raw: string) => ({ raw, decimals: 18 });
const wallet: WalletOverview = {
  address: "0x00000000000000000000000000000000000000aa",
  label: "Main",
  pricesAvailable: true,
  chains: [
    {
      chain: "bsc",
      coverage: "complete",
      unpricedCount: 1,
      totalUsd: 1600.5,
      visible: [
        {
          chain: "bsc",
          kind: "native",
          symbol: "BNB",
          name: "BNB",
          amount: amount("1000000000000000000"),
          valueUsd: 600,
        },
        {
          chain: "bsc",
          kind: "token",
          address: USDT,
          symbol: "USDT",
          name: "Tether",
          amount: amount("700000000000000000000"),
          valueUsd: 700,
        },
        {
          chain: "bsc",
          kind: "token",
          address: CAKE,
          symbol: "CAKE",
          name: "Cake",
          amount: amount("100000000000000000000"),
          valueUsd: 300,
        },
        {
          chain: "bsc",
          kind: "token",
          address: DUST,
          symbol: "DUST",
          name: "Dust",
          amount: amount("5"),
          valueUsd: 0.5,
        },
      ],
      hidden: [
        {
          chain: "bsc",
          kind: "token",
          address: SPAM,
          symbol: "FREE",
          name: "Free",
          amount: amount("9"),
          spam: "bait-words",
        },
      ],
    },
  ],
} as unknown as WalletOverview;

describe("24-hour change", () => {
  it("asks the largest priced tokens per network, never spam", () => {
    expect(changeTokens([wallet])).toEqual({ bsc: [CAKE, DUST, USDT].sort() });
  });

  it("values today's holdings at the price 24 hours ago; holdings without both prices are left out", () => {
    expect(quoteChange({ usd: 110, usd24h: 100 })).toBeCloseTo(0.1, 9);
    expect(quoteChange({ usd: 110, usd24h: null })).toBeNull();
    const result = dayChange([wallet], {
      bsc: {
        native: { usd: 600, usd24h: 500 }, // +20 %: $500 -> $600
        [USDT]: { usd: 1, usd24h: 1 },
        [CAKE]: { usd: 3, usd24h: null }, // no old price
      },
    })!;
    expect(result.usd).toBeCloseTo(100, 6);
    expect(result.percent).toBeCloseTo(100 / 1200, 9);
    expect(result.covered).toBeCloseTo(1300 / 1600.5, 9);
    expect(result.byKey.get("native:BNB")).toBeCloseTo(0.2, 9);
    expect(result.byKey.has(`bsc:${CAKE}`)).toBe(false);
    expect(dayChange([wallet], {})).toBeNull();
  });

  it("collapses holdings under $1 or without a price, and sorts the rest", () => {
    const { holdings } = combinePortfolio([wallet]);
    const byValue = arrangeHoldings(holdings, "value", true, null);
    expect(byValue.main.map((h) => h.symbol)).toEqual(["USDT", "BNB", "CAKE"]);
    expect(byValue.small.map((h) => h.symbol)).toEqual(["DUST"]);
    const changes = new Map([
      ["native:BNB", 0.2],
      ["asset:usdt", 0],
    ]);
    // Holdings without a 24-hour price go last in either direction.
    expect(arrangeHoldings(holdings, "change", true, changes).main.map((h) => h.symbol)).toEqual([
      "BNB",
      "USDT",
      "CAKE",
    ]);
    expect(arrangeHoldings(holdings, "change", false, changes).main.map((h) => h.symbol)).toEqual([
      "USDT",
      "BNB",
      "CAKE",
    ]);
    expect(arrangeHoldings(holdings, "name", false, null).main.map((h) => h.symbol)).toEqual(["BNB", "CAKE", "USDT"]);
  });
});

describe("progressive history parts", () => {
  it("reads the newest week first, then larger parts, newest first", () => {
    expect(laterParts(7)).toEqual([]);
    expect(laterParts(30)).toEqual([
      { offset: 7, count: 14 },
      { offset: 21, count: 9 },
    ]);
    expect(laterParts(53)).toEqual([
      { offset: 7, count: 14 },
      { offset: 21, count: 32 },
    ]);
  });

  it("rounds the chart's top to a readable value", () => {
    expect(niceMax(1531)).toBe(2000);
    expect(niceMax(480)).toBe(500);
    expect(niceMax(0)).toBe(1);
  });
});
