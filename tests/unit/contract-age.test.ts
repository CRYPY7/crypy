import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  archive: true,
  createdAt: 1_234_567n,
  reads: 0,
}));

vi.mock("@/server/chains/evm/providers", () => ({
  getEvmClient: () => ({ getBlockNumber: async () => 40_000_000n }),
  oldStateClient: async () =>
    state.archive
      ? {
          getCode: async ({ blockNumber }: { blockNumber: bigint }) => {
            state.reads += 1;
            return blockNumber >= state.createdAt ? "0x6080" : "0x";
          },
          getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ timestamp: 1_600_000_000n + blockNumber }),
        }
      : null,
}));

import { getChain } from "@/config/chains";
import { clearContractAges, contractAge } from "@/server/chains/evm/contract-age";

const SPENDER = "0x" + "12".repeat(20);

describe("contract age (CRYPY's own creation time)", () => {
  beforeEach(() => {
    clearContractAges();
    state.archive = true;
    state.reads = 0;
  });

  it("finds the creation block by halving the range, and its time", async () => {
    const age = await contractAge(getChain("bsc")!, SPENDER);
    expect(age).toEqual({ block: 1_234_567, createdAt: 1_600_000_000 + 1_234_567 });
    expect(state.reads).toBeLessThan(30);
  });

  it("keeps a found answer (no second read)", async () => {
    await contractAge(getChain("bsc")!, SPENDER);
    const before = state.reads;
    await contractAge(getChain("bsc")!, SPENDER.toUpperCase().replace("0X", "0x"));
    expect(state.reads).toBe(before);
  });

  it("returns null without a node that keeps old state", async () => {
    state.archive = false;
    expect(await contractAge(getChain("bsc")!, SPENDER)).toBeNull();
  });
});
