import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { type PoolFlow, buildCandles, readFlows, statsFor, units } from "@/lib/market/trades";

const POOL = "0x" + "a".repeat(40);
const BASE = "0x" + "b".repeat(40);
const QUOTE = "0x" + "c".repeat(40);
const USER = "0x" + "d".repeat(40);
const ROUTER = "0x" + "e".repeat(40);
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const E18 = 10n ** 18n;

let seq = 0;
const flow = (
  n: number,
  asset: "base" | "quote",
  incoming: boolean,
  value: bigint,
  party = USER,
  time = 1_000 + n * 60,
) => ({ id: `${n}:${seq++}`, hash: hash(n), block: 100 + n, time, asset, incoming, party, value }) satisfies PoolFlow;

describe("market trades from pool flows", () => {
  it("reads buys, sells and liquidity changes per transaction", () => {
    const flows = [
      flow(1, "quote", true, 2_000_000n, ROUTER), // buy: 2 USDC in…
      flow(1, "base", false, 4n * E18), // …4 tokens out to the user
      flow(2, "base", true, E18), // sell: 1 token in…
      flow(2, "quote", false, 600_000n), // …0.6 USDC out
      flow(3, "base", true, 10n * E18), // liquidity added
      flow(3, "quote", true, 5_000_000n),
      flow(4, "base", false, 2n * E18), // liquidity removed
      flow(4, "quote", false, 1_000_000n),
      flow(5, "quote", true, 7n), // a donation: not a trade
    ];
    const { trades, liquidity } = readFlows(flows, { base: 18, quote: 6 });
    expect(trades.map((t) => [t.side, t.base, t.quote, t.price, t.party])).toEqual([
      ["sell", E18.toString(), "600000", 0.6, USER],
      ["buy", (4n * E18).toString(), "2000000", 0.5, USER],
    ]);
    expect(liquidity.map((l) => l.kind)).toEqual(["remove", "add"]);
  });

  it("nets several movements in one transaction and ignores repeats and cut-off blocks", () => {
    const a = flow(1, "quote", true, 3_000_000n);
    const flows = [a, a, flow(1, "base", false, 3n * E18), flow(1, "base", true, E18), flow(0, "base", false, E18)];
    const { trades } = readFlows(flows, { base: 18, quote: 6 }, 100);
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({ side: "buy", base: (2n * E18).toString(), price: 1.5 });
  });

  it("builds candles that open at the previous close and skip empty periods", () => {
    const { trades } = readFlows(
      [
        flow(1, "quote", true, 1_000_000n, USER, 0),
        flow(1, "base", false, E18, USER, 0),
        flow(2, "quote", true, 3_000_000n, USER, 30),
        flow(2, "base", false, E18, USER, 30),
        flow(3, "base", true, E18, USER, 200),
        flow(3, "quote", false, 2_000_000n, USER, 200),
      ],
      { base: 18, quote: 6 },
    );
    expect(buildCandles(trades, 60, 6)).toEqual([
      { time: 0, open: 1, high: 3, low: 1, close: 3, volume: 4, trades: 2 },
      { time: 180, open: 3, high: 3, low: 2, close: 2, volume: 2, trades: 1 },
    ]);
  });

  it("works out 24h figures only from what the history covers", () => {
    const now = 200_000;
    const make = (n: number, time: number, price: bigint, side: "buy" | "sell") =>
      side === "buy"
        ? [flow(n, "quote", true, price, USER, time), flow(n, "base", false, E18, USER, time)]
        : [flow(n, "base", true, E18, USER, time), flow(n, "quote", false, price, USER, time)];
    const { trades } = readFlows(
      [
        ...make(1, now - 90_000, 1_000_000n, "buy"),
        ...make(2, now - 3_600, 2_000_000n, "buy"),
        ...make(3, now - 60, 1_500_000n, "sell"),
      ],
      { base: 18, quote: 6 },
    );
    const stats = statsFor(trades, 86_400, now, 6, false);
    expect(stats).toMatchObject({ last: 1.5, change: 0.5, volume: 3.5, buys: 1, sells: 1, covered: 90_000 });
    // Without anything older, the change is only known when the whole history was read.
    const recent = trades.filter((t) => t.time > now - 86_400);
    expect(statsFor(recent, 86_400, now, 6, false).change).toBeNull();
    expect(statsFor(recent, 86_400, now, 6, true).change).toBeCloseTo(-0.25, 8);
  });

  it("converts raw amounts to whole units", () => {
    expect(units(1_500_000n, 6)).toBe(1.5);
    expect(units(-25n * 10n ** 17n, 18)).toBe(-2.5);
    expect(units(0n, 18)).toBe(0);
  });
});

describe("market transfer parsing", () => {
  it("keeps the pool's movements of the two tokens and drops anything else", async () => {
    const { parsePoolTransfer } = await import("@/server/market/service");
    const raw = {
      uniqueId: `${hash(9)}:log:3`,
      hash: hash(9),
      blockNum: "0x10",
      from: USER,
      to: POOL,
      rawContract: { address: BASE, value: "0x0de0b6b3a7640000" },
      metadata: { blockTimestamp: "2026-12-04T10:00:00.000Z" },
    };
    expect(parsePoolTransfer(raw, POOL, BASE, QUOTE)).toEqual({
      id: `${hash(9)}:log:3`,
      hash: hash(9),
      block: 16,
      time: Date.parse("2026-12-04T10:00:00.000Z") / 1000,
      asset: "base",
      incoming: true,
      party: USER,
      value: E18,
    });
    expect(parsePoolTransfer({ ...raw, from: POOL, to: USER }, POOL, BASE, QUOTE)).toMatchObject({
      incoming: false,
      party: USER,
    });
    expect(parsePoolTransfer({ ...raw, to: USER }, POOL, BASE, QUOTE)).toBeNull();
    expect(parsePoolTransfer({ ...raw, rawContract: { address: USER, value: "0x1" } }, POOL, BASE, QUOTE)).toBeNull();
    expect(parsePoolTransfer({ ...raw, metadata: {} }, POOL, BASE, QUOTE)).toBeNull();
    expect(parsePoolTransfer({ ...raw, hash: "0x12" }, POOL, BASE, QUOTE)).toBeNull();
  });
});
