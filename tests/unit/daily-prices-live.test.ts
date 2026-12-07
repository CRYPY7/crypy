/**
 * Foundation A live (LIVE=1, with ALCHEMY_API_KEY loaded, e.g. `node --env-file=.env.local`): the last block of a past
 * UTC day on BNB Chain from block headers, and CAKE's and BNB's prices at that block from CRYPY's own pool method on
 * the old-state node.
 */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { dayEnd, lastClosedDays } from "@/lib/prices/days";
import { evmDayCloseBlock, evmPricesAtBlock } from "@/server/chains/evm/daily-prices";
import { getEvmClient } from "@/server/chains/evm/providers";

describe.skipIf(process.env.LIVE !== "1")("daily prices (live)", () => {
  it("a past day's last block on BNB Chain, and prices read at it", async () => {
    const chain = getChain("bsc")!;
    const day = lastClosedDays(3)[0]!;
    const block = await evmDayCloseBlock(chain, day);
    expect(block).not.toBeNull();
    const client = getEvmClient(chain);
    const [last, next] = await Promise.all([
      client.getBlock({ blockNumber: block! }),
      client.getBlock({ blockNumber: block! + 1n }),
    ]);
    // The block is the day's last: it is before midnight, and the next one is at or after it.
    expect(Number(last.timestamp)).toBeLessThan(dayEnd(day));
    expect(Number(next.timestamp)).toBeGreaterThanOrEqual(dayEnd(day));
    const cake = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
    const prices = await evmPricesAtBlock(chain, [{ address: cake, decimals: 18 }], block!);
    console.log(day, String(block), JSON.stringify(prices && { native: prices.native, cake: prices.tokens.get(cake) }));
    if (prices === null) return; // No old-state node configured here: said so by the caller.
    expect(prices.native!.usd).toBeGreaterThan(50);
    expect(prices.tokens.get(cake)!.usd).toBeGreaterThan(0);
  }, 120_000);
});
