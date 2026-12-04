import { describe, expect, it } from "vitest";
import { getAddress } from "viem";
import { chains, liveChains } from "@/config/chains";

describe("chain list", () => {
  it("has the eight live EVM chains, each with a unique id and checksummed common tokens", () => {
    expect(liveChains.map((c) => c.key)).toEqual([
      "ethereum",
      "bsc",
      "base",
      "arbitrum",
      "polygon",
      "optimism",
      "avalanche",
      "linea",
    ]);
    expect(new Set(chains.map((c) => c.evmChainId)).size).toBe(chains.length);
    for (const c of chains) for (const t of c.commonTokens) expect(getAddress(t), `${c.key} ${t}`).toBe(t);
  });

  it("offers Transaction Preview everywhere except Avalanche, whose free nodes don't simulate", () => {
    expect(liveChains.filter((c) => !c.capabilities.simulate).map((c) => c.key)).toEqual(["avalanche"]);
  });

  it("borrows a coin price only from a chain with the same coin", () => {
    for (const c of chains.filter((x) => x.nativePriceFrom)) {
      const source = chains.find((x) => x.key === c.nativePriceFrom)!;
      expect(source.nativeSymbol, c.key).toBe(c.nativeSymbol);
    }
  });
});
