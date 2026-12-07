/**
 * Timelock inspector (F-174), live (real nodes). Run with:  LIVE=1 pnpm test tests/unit/timelock-live.test.ts
 */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmTimelock } from "@/server/chains/evm/timelock";

const live = process.env.LIVE === "1";
// Uniswap governance Timelock (Compound-style) and Arbitrum DAO's L1 timelock (OpenZeppelin TimelockController).
const UNISWAP_TIMELOCK = "0x1a9C8182C09F50C8318d769245beA52c32BE35BC";
const ARBITRUM_L1_TIMELOCK = "0xE6841D92B0C345144506576eC13ECf5103aC7f49";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";

describe.skipIf(!live)("timelock inspector (live)", () => {
  it("reads a Compound-style timelock", async () => {
    const t = await getEvmTimelock(getChain("ethereum")!, UNISWAP_TIMELOCK);
    expect(t?.kind).toBe("compound");
    expect(t!.minDelay).toBeGreaterThan(0);
    expect(t!.gracePeriod).toBeGreaterThan(0);
  });

  it("reads an OpenZeppelin TimelockController", async () => {
    const t = await getEvmTimelock(getChain("ethereum")!, ARBITRUM_L1_TIMELOCK);
    expect(t?.kind).toBe("openzeppelin");
    expect(t!.minDelay).toBeGreaterThan(0);
  });

  it("returns null for a contract that isn't a timelock", async () => {
    expect(await getEvmTimelock(getChain("ethereum")!, USDT)).toBeNull();
  });
});
