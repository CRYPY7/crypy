/**
 * New tokens minted (F-064), live. Run with:  LIVE=1 pnpm test tests/unit/token-mints-live.test.ts
 * Uses Alchemy when ALCHEMY_API_KEY is set (vitest doesn't load .env.local by itself), else the recent-blocks fallback.
 */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmMints } from "@/server/chains/evm/mints";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("mints (live)", () => {
  it("USDC on Ethereum: Circle's mints, newest first", async () => {
    const h = await getEvmMints(getChain("ethereum")!, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
    expect(["full", "more", "recent"]).toContain(h.coverage);
    for (let i = 1; i < h.mints.length; i++) expect(h.mints[i - 1]!.block).toBeGreaterThanOrEqual(h.mints[i]!.block);
    if (h.coverage !== "recent") expect(h.mints.length).toBeGreaterThan(0);
  }, 60_000);

  it("USDT: issued without a Transfer event, so no mints are listed (a known limit, said on the page)", async () => {
    const h = await getEvmMints(getChain("ethereum")!, "0xdAC17F958D2ee523a2206206994597C13D831ec7");
    if (h.coverage !== "recent") expect(h.mints).toEqual([]);
  }, 60_000);
});
