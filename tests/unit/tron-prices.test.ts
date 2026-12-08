/** Tron prices (step 1 part B2) with fixed readings: the EVM engine's rule (deepest quote side, $5,000 minimum). */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const USDT = "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c";
const WTRX = "0x891cdb91d149f23b1a45d9c5ca78a88d0cb44c18";
const TOKEN = "0x" + "ab".repeat(20);

describe("Tron price choice", () => {
  it("the deepest pool above $5,000 sets the price; thin pools never do", async () => {
    const { deepestPrices } = await import("@/server/chains/tron/prices");
    const quoteUsd = new Map([
      [USDT, 1],
      [WTRX, 0.3],
    ]);
    const best = deepestPrices(
      [
        // $4,000 of USDT: too thin, even at a wild price.
        { token: TOKEN, quote: USDT, priceInQuote: 99, quoteAmount: 4_000 },
        // 100,000 WTRX = $30,000: deepest.
        { token: TOKEN, quote: WTRX, priceInQuote: 10, quoteAmount: 100_000 },
        // $20,000 of USDT.
        { token: TOKEN.toUpperCase().replace("0X", "0x"), quote: USDT, priceInQuote: 3.1, quoteAmount: 20_000 },
      ],
      quoteUsd,
    );
    expect(best.get(TOKEN)).toEqual({ usd: 3, depthUsd: 30_000, dex: "SunSwap v2" });
  });

  it("a quote coin without a USD price can't price anything", async () => {
    const { deepestPrices } = await import("@/server/chains/tron/prices");
    const best = deepestPrices(
      [{ token: TOKEN, quote: WTRX, priceInQuote: 10, quoteAmount: 1e9 }],
      new Map([[USDT, 1]]),
    );
    expect(best.size).toBe(0);
  });
});
