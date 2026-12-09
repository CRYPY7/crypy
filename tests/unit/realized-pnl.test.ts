/** F-097 realized profit and loss with fixed answers (no network): the average-cost method and the service. */
import { afterAll, describe, expect, it, vi } from "vitest";
import { type Leg, combinePnl, computeRealized, pnlDays } from "@/lib/portfolio/realized";

vi.mock("server-only", () => ({}));

const E18 = 10n ** 18n;
const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const USDT = "0x55d398326f99059ff775485246999027b3197955";
const SPAM = "0x" + "6".repeat(40);
const ME = "0x" + "a".repeat(40);
const MINE = "0x" + "b".repeat(40);
const POOL = "0x" + "c".repeat(40);
const NOW = Date.parse("2026-12-07T12:00:00Z");

const leg = (
  hash: string,
  block: number,
  direction: Leg["direction"],
  token: string,
  whole: number,
  other = POOL,
): Leg => ({
  hash,
  block,
  direction,
  token,
  raw: BigInt(Math.round(whole * 1e6)) * 10n ** 12n,
  decimals: 18,
  symbol: token === "native" ? "BNB" : token === CAKE ? "CAKE" : token === USDT ? "USDT" : "SPAM",
  counterparty: other,
});

// Day 1 = blocks 1–100, day 2 = 101–200, day 3 = 201–300.
const dayOf = (b: number) => (b <= 100 ? "2026-12-01" : b <= 200 ? "2026-12-02" : b <= 300 ? "2026-12-03" : null);
const PRICES: Record<string, Record<string, number | null>> = {
  "2026-11-30": { native: 500, [CAKE]: 2, [USDT]: 1 },
  "2026-12-01": { native: 500, [CAKE]: 2, [USDT]: 1, [SPAM]: null },
  "2026-12-02": { native: 600, [CAKE]: 3, [USDT]: 1 },
  "2026-12-03": { native: 600, [CAKE]: 4, [USDT]: 1 },
};
const price = (day: string, token: string) => PRICES[day]?.[token];

describe("average-cost realized profit and loss", () => {
  it("a period's days and the day before it", () => {
    expect(pnlDays("7d", NOW)).toEqual({
      openDay: "2026-11-29",
      days: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"],
    });
    expect(pnlDays("90d", NOW).days).toHaveLength(90);
  });

  it("buys, sells, opening holdings, gifts and own-wallet moves", () => {
    const result = computeRealized({
      chain: "bsc",
      legs: [
        // Day 1: 200 USDT → 100 CAKE (cost $200, $2 each).
        leg("0x1", 50, "out", USDT, 200),
        leg("0x1", 50, "in", CAKE, 100),
        // Day 1: an airdrop of spam (no price) and 10 CAKE from someone else (joins at $2).
        leg("0x2", 60, "in", SPAM, 1000),
        leg("0x3", 70, "in", CAKE, 10),
        // Day 2: 1 BNB (held from before, opened at $500) → 600 USDT: +$100.
        leg("0x4", 150, "out", "native", 1),
        leg("0x4", 150, "in", USDT, 600),
        // Day 3: 55 CAKE → 220 USDT ($4 each); average cost $2: +$110.
        leg("0x5", 250, "out", CAKE, 55),
        leg("0x5", 250, "in", USDT, 220),
        // Day 3: 20 CAKE to my other wallet: a move, no profit.
        leg("0x6", 260, "out", CAKE, 20, MINE),
      ],
      dayOf,
      price,
      openDay: "2026-11-30",
      opening: new Map([
        ["native", { raw: 2n * E18, decimals: 18, symbol: "BNB" }],
        [USDT, { raw: 500n * E18, decimals: 18, symbol: "USDT" }],
      ]),
      own: new Set([MINE]),
      internalIncluded: false,
      partial: false,
    });
    expect(result.pending).toBe(false);
    expect(result.swaps).toBe(3);
    const by = Object.fromEntries(result.rows.map((r) => [r.symbol, r]));
    expect(by.CAKE).toMatchObject({ bought: 100, boughtCost: 200, received: 10, sold: 55, proceeds: 220, sent: 20 });
    expect(by.CAKE!.realized).toBeCloseTo(110, 6);
    expect(by.BNB!.realized).toBeCloseTo(100, 6);
    expect(by.BNB).toMatchObject({ opening: 2, openingCost: 1000, sold: 1, proceeds: 600 });
    // USDT spent at $1 and received at $1: no profit or loss.
    expect(by.USDT!.realized).toBeCloseTo(0, 6);
    expect(result.realized).toBeCloseTo(210, 6);
    // The move to my own wallet is not a possible sale; nothing else left outside a swap.
    expect(result.possibleSales).toEqual({ count: 0, usd: 0 });
    // An airdrop alone isn't a trade: it moves the average cost but isn't listed.
    expect(by.SPAM).toBeUndefined();
  });

  it("liquidity added and taken back, and new tokens minted, are kept apart from swaps (task 6)", () => {
    const LP = "0x" + "d".repeat(40);
    const NEW = "0x" + "e".repeat(40);
    const FACTORY = "0x" + "f".repeat(40);
    const ZERO = "0x" + "0".repeat(40);
    const lp = (hash: string, block: number, direction: Leg["direction"], whole: number, other: string): Leg => ({
      ...leg(hash, block, direction, LP, whole, other),
      symbol: "Cake-LP",
    });
    const minted = (hash: string, block: number, whole: number): Leg => ({
      ...leg(hash, block, "in", NEW, whole, ZERO),
      symbol: "SUN",
    });
    const result = computeRealized({
      chain: "bsc",
      legs: [
        // Token Creator: a 0.1 BNB fee, 2,000,000 new tokens from the zero address.
        leg("0xa", 10, "out", "native", 0.1, FACTORY),
        minted("0xa", 10, 2_000_000),
        // Add liquidity: new tokens and USDT into the pool (the LP token's own address), LP tokens minted back.
        { ...leg("0xb", 20, "out", NEW, 1_000_000, LP), symbol: "SUN" },
        leg("0xb", 20, "out", USDT, 100, LP),
        lp("0xb", 20, "in", 316, ZERO),
        // Take it back: the LP tokens to their pool, the tokens back.
        lp("0xc", 150, "out", 316, LP),
        { ...leg("0xc", 150, "in", NEW, 1_000_000, LP), symbol: "SUN" },
        leg("0xc", 150, "in", USDT, 100, LP),
        // A move to my own other wallet, and a real swap.
        leg("0xd", 160, "out", CAKE, 5, MINE),
        leg("0xe", 250, "out", USDT, 40),
        leg("0xe", 250, "in", CAKE, 10),
      ],
      dayOf,
      price,
      openDay: "2026-11-30",
      opening: new Map([[USDT, { raw: 200n * E18, decimals: 18, symbol: "USDT" }]]),
      own: new Set([MINE]),
      internalIncluded: true,
      partial: false,
    });
    expect(result.swaps).toBe(1);
    expect(result.liquidityTxs).toBe(2);
    expect(result.mints).toBe(1);
    const by = Object.fromEntries(result.rows.map((r) => [r.symbol, r]));
    expect(by.SUN).toMatchObject({ minted: 2_000_000, liquidityIn: 1_000_000, liquidityOut: 1_000_000, swaps: 0 });
    expect(by["Cake-LP"]).toMatchObject({ swaps: 0, sold: 0, bought: 0, liquidityTxs: 2 });
    expect(by.USDT).toMatchObject({ swaps: 1, sold: 40, realized: 0 });
    expect(by.CAKE).toMatchObject({ bought: 10, swaps: 1 });
    expect(result.rows.every((r) => r.realized === 0)).toBe(true);
  });

  it("selling more than was known to be held: cost unknown, not added up; token sends may be sales", () => {
    const result = computeRealized({
      chain: "bsc",
      legs: [
        leg("0x1", 150, "out", CAKE, 10),
        leg("0x1", 150, "in", USDT, 30),
        leg("0x2", 250, "out", CAKE, 5, "0x" + "d".repeat(40)),
      ],
      dayOf,
      price,
      openDay: "2026-11-30",
      opening: new Map(),
      own: new Set(),
      internalIncluded: false,
      partial: true,
    });
    const cake = result.rows.find((r) => r.symbol === "CAKE")!;
    expect(cake.costUnknown).toBe(true);
    expect(cake.realized).toBe(0);
    expect(result.possibleSales).toEqual({ count: 1, usd: 20 });
    expect(result.partial).toBe(true);
  });

  it("a day whose prices aren't ready yet makes the answer pending", () => {
    const result = computeRealized({
      chain: "bsc",
      legs: [leg("0x1", 350, "out", USDT, 1), leg("0x1", 350, "in", CAKE, 1)],
      dayOf: () => "2026-12-04",
      price,
      openDay: "2026-11-30",
      opening: new Map(),
      own: new Set(),
      internalIncluded: true,
      partial: false,
    });
    expect(result.pending).toBe(true);
  });

  it("adds wallets and networks: the same token on one network is one row", () => {
    const row = { token: CAKE, symbol: "CAKE", opening: 0, openingCost: 0, bought: 1, boughtCost: 2, sold: 1 };
    const part = (realized: number) => ({
      chain: "bsc",
      rows: [
        {
          ...row,
          proceeds: 3,
          received: 0,
          sent: 0,
          realized,
          costUnknown: false,
          unpriced: false,
          swaps: 2,
          liquidityIn: 0,
          liquidityOut: 0,
          liquidityTxs: 0,
          minted: 0,
        },
      ],
      realized,
      swaps: 2,
      possibleSales: { count: 1, usd: 5 },
      unpricedLegs: 0,
      partial: false,
      liquidityTxs: 1,
      mints: 0,
    });
    const all = combinePnl([part(1), part(2)]);
    expect(all.rows).toHaveLength(1);
    expect(all.rows[0]).toMatchObject({ chain: "bsc", bought: 2, proceeds: 6, realized: 3 });
    expect(all.possibleSales).toEqual({ count: 2, usd: 10 });
    expect(all.liquidityTxs).toBe(2);
  });
});

// The service with a fixed adapter: day blocks, transfers, opening balances and prices.
const reads = { transfers: 0, balances: 0 };
vi.mock("@/server/chains/registry", () => ({
  registry: {
    adapters: [
      {
        family: "evm",
        getDayCloseBlock: async (_c: unknown, day: string) =>
          BigInt(Date.parse(`${day}T00:00:00Z`) / 86_400_000) * 100n,
        getWalletTransfers: async () => {
          reads.transfers++;
          const block = Number(BigInt(Date.parse("2026-12-03T00:00:00Z") / 86_400_000) * 100n) - 50;
          const t = (direction: "in" | "out", address: string | null, amount: bigint) => ({
            id: `${direction}${address}`,
            chain: "bsc",
            hash: "0x" + "1".repeat(64),
            block,
            time: null,
            direction,
            kind: address ? "token" : "coin",
            internal: false,
            from: direction === "in" ? POOL : ME,
            to: direction === "in" ? ME : POOL,
            asset: { address, symbol: address ? "CAKE" : "BNB", decimals: 18, tokenId: null },
            amount: amount.toString(),
          });
          return {
            transfers: [t("out", null, E18), t("in", CAKE, 300n * E18)],
            complete: true,
            internalIncluded: false,
          };
        },
        getBalancesAtBlock: async () => {
          reads.balances++;
          return { native: 3n * E18, tokens: new Map() };
        },
        getPricesAtBlock: async (_c: unknown, tokens: { address: string }[], block: bigint) => {
          // 2026-12-03 closes at a higher BNB price than the days before.
          const late = block >= BigInt(Date.parse("2026-12-03T00:00:00Z") / 86_400_000) * 100n;
          return {
            native: { usd: late ? 600 : 500, source: "test" },
            tokens: new Map(tokens.map((t) => [t.address, { usd: 2, source: "test" }])),
          };
        },
      },
    ],
  },
}));
vi.mock("@/server/heavy/queue", () => ({ runHeavy: <T>(fn: () => Promise<T>) => fn() }));

process.env.PGLITE_DIR = "memory";
const { resetDb } = await import("@/server/db/client");
const { walletRealized, resetRealizedCache } = await import("@/server/services/realized-pnl");

describe("one wallet's realized profit and loss", () => {
  afterAll(() => {
    resetRealizedCache();
    return resetDb();
  });

  it("reads transfers, the opening balances and the trade day's prices; saved for 15 minutes", async () => {
    const answer = await walletRealized("bsc", ME, "7d", [MINE], NOW);
    if (answer.status !== "ok") throw new Error(answer.status);
    // 1 BNB opened at $500, sold on 2026-12-03 for 300 CAKE at $2 = $600: +$100.
    expect(answer.realized).toBeCloseTo(100, 6);
    expect(answer.swaps).toBe(1);
    expect(answer.pending).toBe(false);
    expect(answer.rows.map((r) => r.symbol).sort()).toEqual(["BNB", "CAKE"]);
    await walletRealized("bsc", ME, "7d", [MINE], NOW);
    expect(reads).toEqual({ transfers: 1, balances: 1 });
  });

  it("unknown networks say so", async () => {
    expect(await walletRealized("nope", ME, "7d", [], NOW)).toEqual({ status: "unsupported" });
  });
});
