/**
 * Foundation A with fixed answers (no network): UTC days, and the shared daily price store reading each token and day
 * once, newest days first, saving "no price" too, and saying when no old-state node is configured.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { daysBetween, dayEnd, isClosed, isDay, lastClosedDays, utcDay } from "@/lib/prices/days";

vi.mock("server-only", () => ({}));

const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const THIN = "0x" + "1".repeat(40);
const calls = { block: [] as string[], prices: [] as { block: bigint; tokens: string[] }[] };
let archive = true;

vi.mock("@/server/chains/registry", () => ({
  registry: {
    adapters: [
      {
        family: "evm",
        getDayCloseBlock: async (_c: unknown, day: string) => {
          calls.block.push(day);
          return day < "2020-09-01" ? null : BigInt(Date.parse(`${day}T00:00:00Z`) / 1000);
        },
        getPricesAtBlock: async (_c: unknown, tokens: { address: string }[], block: bigint) => {
          calls.prices.push({ block, tokens: tokens.map((t) => t.address) });
          if (!archive) return null;
          return {
            native: { usd: 600, source: "PancakeSwap v2" },
            tokens: new Map(
              tokens.filter((t) => t.address === CAKE).map((t) => [t.address, { usd: 2.5, source: "PancakeSwap v3" }]),
            ),
          };
        },
      },
    ],
  },
}));

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const { dailyPrices, NATIVE } = await import("@/server/services/daily-prices");

const NOW = Date.parse("2026-12-07T12:00:00Z");

describe("UTC days", () => {
  it("formats, checks and lists days", () => {
    expect(utcDay(NOW)).toBe("2026-12-07");
    expect(isDay("2026-02-28")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-2-3")).toBe(false);
    expect(dayEnd("2026-12-06")).toBe(Date.parse("2026-12-07T00:00:00Z") / 1000);
    expect(isClosed("2026-12-06", NOW)).toBe(true);
    expect(isClosed("2026-12-07", NOW)).toBe(false);
    expect(lastClosedDays(3, NOW)).toEqual(["2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(daysBetween("2026-02-27", "2026-03-01")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
    expect(daysBetween("2026-03-02", "2026-03-01")).toEqual([]);
  });
});

describe("daily price store", () => {
  afterAll(() => resetDb());

  it("reads each closed day once, newest first, within the limit; saves 'no price' too", async () => {
    const db = await getDb();
    const days = lastClosedDays(5, NOW);
    const tokens = [
      { address: CAKE.toUpperCase().replace("0X", "0x"), decimals: 18 },
      { address: THIN, decimals: 18 },
    ];
    const first = await dailyPrices("bsc", tokens, [...days, "2026-12-07", "junk"], { db, now: NOW, maxReads: 3 });
    // Today isn't closed and "junk" isn't a day: never read. The 3 newest days were read; 2 are pending.
    expect(calls.block).toEqual(["2026-12-06", "2026-12-05", "2026-12-04"]);
    expect(first.pending).toEqual(["2026-12-02", "2026-12-03"]);
    expect(first.archive).toBe(true);
    const day = first.prices.get("2026-12-06")!;
    expect(day.get(NATIVE)).toEqual({ usd: 600, source: "PancakeSwap v2" });
    expect(day.get(CAKE)).toEqual({ usd: 2.5, source: "PancakeSwap v3" });
    expect(day.get(THIN)).toEqual({ usd: null, source: null });

    // The next call reads only what's missing; days already saved cost nothing.
    calls.block.length = 0;
    calls.prices.length = 0;
    const second = await dailyPrices("bsc", tokens, days, { db, now: NOW });
    expect(calls.block).toEqual(["2026-12-03", "2026-12-02"]);
    expect(second.pending).toEqual([]);
    expect([...second.prices.keys()]).toEqual(days);

    // A new token on saved days: only that token is read, at the saved day blocks (no block lookups again).
    calls.block.length = 0;
    calls.prices.length = 0;
    const other = "0x" + "2".repeat(40);
    await dailyPrices("bsc", [...tokens, { address: other, decimals: 18 }], days.slice(-1), { db, now: NOW });
    expect(calls.block).toEqual([]);
    expect(calls.prices).toEqual([{ block: BigInt(Date.parse("2026-12-06T00:00:00Z") / 1000), tokens: [other] }]);
  });

  it("days before the chain existed are 'no price'; no old-state node stops and says so", async () => {
    const db = await getDb();
    const early = await dailyPrices("bsc", [{ address: CAKE, decimals: 18 }], ["2020-08-01"], { db, now: NOW });
    expect(early.prices.get("2020-08-01")!.get(CAKE)).toEqual({ usd: null, source: null });

    archive = false;
    calls.prices.length = 0;
    const none = await dailyPrices("ethereum", [{ address: CAKE, decimals: 18 }], lastClosedDays(3, NOW), {
      db,
      now: NOW,
    });
    expect(none.archive).toBe(false);
    expect(none.pending).toHaveLength(3);
    expect(calls.prices).toHaveLength(1);
    archive = true;
  });

  it("unknown networks and empty requests read nothing", async () => {
    const db = await getDb();
    const result = await dailyPrices("nope", [{ address: CAKE, decimals: 18 }], ["2026-12-01"], { db, now: NOW });
    expect(result).toEqual({ prices: new Map(), pending: [], archive: false });
  });
});
