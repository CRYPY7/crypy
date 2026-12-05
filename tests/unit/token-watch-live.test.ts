/** F-221 live: CAKE's price now and a day ago from BNB Chain DEX pools (LIVE=1). */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmTokenQuotes } from "@/server/chains/evm/token-quotes";

describe.skipIf(process.env.LIVE !== "1")("token quotes (live)", () => {
  it("CAKE now and 24 hours ago", async () => {
    const cake = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
    const q = (await getEvmTokenQuotes(getChain("bsc")!, [cake])).get(cake)!;
    console.log(JSON.stringify(q));
    expect(q.usd).toBeGreaterThan(0);
    // A day-old price needs a node that keeps old state (free Alchemy in .env.local).
    if (q.usd24h !== null) expect(q.usd24h).toBeGreaterThan(0);
  }, 90_000);
});
