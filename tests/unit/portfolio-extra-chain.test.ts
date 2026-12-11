import { describe, expect, it } from "vitest";
import { extraList, LIMITS, planChains, portfolioChains } from "@/lib/plans/plans";

/** A plan with one extra network, as visitors had before 2026-12-11 (kept for when the limits are tightened). */
const ONE = { ...LIMITS.visitor, extraChains: 1 };

/** Portfolio's extra networks: every network for everyone; a plan with fewer still works (owner decision 2026-12-11). */
describe("portfolio networks per plan", () => {
  const capable = ["ethereum", "bsc", "base", "arbitrum", "polygon"];

  it("every plan reads the networks each wallet uses, whatever was stored", () => {
    expect(portfolioChains(LIMITS.free, "base")).toBe("used");
    expect(planChains(LIMITS.free, capable)).toEqual(capable);
    expect(portfolioChains(LIMITS.visitor, "base")).toBe("used");
    expect(portfolioChains(LIMITS.pro, "base")).toBe("used");
  });

  it("a stored choice never widens a one-network plan", () => {
    expect(portfolioChains(ONE, "base,polygon")).toBe("ethereum,bsc,base");
    expect(planChains(ONE, capable, extraList("base,polygon"))).toEqual(["ethereum", "bsc", "base"]);
  });

  it("a free network is not counted as the extra one", () => {
    expect(portfolioChains(ONE, "bsc,base")).toBe("ethereum,bsc,base");
  });
});
