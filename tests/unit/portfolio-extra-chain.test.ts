import { describe, expect, it } from "vitest";
import { LIMITS, planChains, portfolioChains } from "@/lib/plans/plans";

/** Portfolio's extra network for signed-in free accounts (plan "Free vs Pro limits", 2026-12-05). */
describe("portfolio networks per plan", () => {
  const capable = ["ethereum", "bsc", "base", "arbitrum", "polygon"];

  it("Pro reads the networks each wallet uses, whatever was stored", () => {
    expect(portfolioChains(LIMITS.pro, "base")).toBe("used");
  });

  it("a free account adds its one chosen network", () => {
    expect(portfolioChains(LIMITS.free, null)).toBe("ethereum,bsc");
    expect(portfolioChains(LIMITS.free, "base")).toBe("ethereum,bsc,base");
    // The plan check on the server still allows only one extra network.
    expect(planChains(LIMITS.free, capable, ["base", "arbitrum"])).toEqual(["ethereum", "bsc", "base"]);
  });

  it("a visitor's stored choice never widens the scan", () => {
    expect(portfolioChains(LIMITS.visitor, "base")).toBe("ethereum,bsc");
  });

  it("a free network is not counted as the extra one", () => {
    expect(portfolioChains(LIMITS.free, "bsc")).toBe("ethereum,bsc");
  });
});
