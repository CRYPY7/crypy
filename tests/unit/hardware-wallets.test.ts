import { describe, expect, it } from "vitest";
import { HARDWARE_WALLETS, walletLink } from "@/config/hardware-wallets";
import en from "../../messages/en.json";

describe("hardware wallets page (X-30)", () => {
  it("links only to https stores; an affiliate link is used only when it's an https link", () => {
    for (const w of HARDWARE_WALLETS) {
      expect(w.url).toMatch(/^https:\/\//);
      expect(walletLink(w)).toEqual(
        w.affiliateUrl.startsWith("https://")
          ? { href: w.affiliateUrl, affiliate: true }
          : { href: w.url, affiliate: false },
      );
    }
    const sample = { ...HARDWARE_WALLETS[0]! };
    expect(walletLink({ ...sample, affiliateUrl: "javascript:alert(1)" })).toEqual({
      href: sample.url,
      affiliate: false,
    });
    expect(walletLink({ ...sample, affiliateUrl: "https://example.com/?ref=crypy" })).toEqual({
      href: "https://example.com/?ref=crypy",
      affiliate: true,
    });
  });

  it("every wallet has a description and every feature a label", () => {
    const hw = en.hardwareWallets as { descriptions: Record<string, string>; features: Record<string, string> };
    for (const w of HARDWARE_WALLETS) {
      expect(hw.descriptions[w.id]).toBeTruthy();
      for (const f of w.features) expect(hw.features[f]).toBeTruthy();
    }
  });
});
