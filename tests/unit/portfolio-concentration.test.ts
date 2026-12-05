/** F-099 portfolio concentration: one holding at least half of the priced value, with a tone by what CRYPY knows. */
import { describe, expect, it } from "vitest";
import type { CombinedHolding } from "@/lib/portfolio/combine";
import { CONCENTRATION_MIN_USD, concentration, isKnownHolding } from "@/lib/portfolio/concentration";

const h = (key: string, valueUsd: number | null): CombinedHolding => ({
  key,
  symbol: key.slice(-3).toUpperCase(),
  name: key,
  chains: ["bsc"],
  amount: 1,
  valueUsd,
  wallets: 1,
  link: null,
});

describe("portfolio concentration", () => {
  it("an unknown token that is most of the value gets a warning", () => {
    const c = concentration({ holdings: [h("bsc:0xabc", 800), h("native:bnb", 200)] });
    expect(c).toMatchObject({ holding: { key: "bsc:0xabc" }, level: "warning" });
    expect(c!.share).toBeCloseTo(0.8);
  });

  it("a chain's coin or a well-known token gets a note", () => {
    expect(concentration({ holdings: [h("native:eth", 900), h("bsc:0xabc", 100)] })?.level).toBe("note");
    expect(concentration({ holdings: [h("asset:usdt", 600), h("native:bnb", 400)] })?.level).toBe("note");
    expect(isKnownHolding({ key: "bsc:0xabc" })).toBe(false);
  });

  it("shares under half, small portfolios and unpriced holdings show nothing", () => {
    expect(concentration({ holdings: [h("native:eth", 450), h("native:bnb", 450), h("asset:usdt", 100)] })).toBeNull();
    expect(concentration({ holdings: [h("bsc:0xabc", CONCENTRATION_MIN_USD - 1)] })).toBeNull();
    expect(concentration({ holdings: [] })).toBeNull();
    // An unpriced holding doesn't count toward the total or become the top one.
    const c = concentration({ holdings: [h("bsc:0xdef", null), h("native:bnb", 300), h("asset:usdt", 100)] });
    expect(c).toMatchObject({ holding: { key: "native:bnb" }, share: 0.75 });
  });
});
