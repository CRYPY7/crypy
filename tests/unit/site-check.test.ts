import { describe, expect, it } from "vitest";
import {
  editDistance,
  hostAndParents,
  hostFromInput,
  hostSignals,
  lookalikeOf,
  siteVerdict,
} from "@/lib/site-check/domain";

/** Website Safety Check (X-02): the browser-side parsing and the warnings that need no list. */
describe("hostFromInput", () => {
  it("keeps only the host of a link, lower-case", () => {
    expect(hostFromInput("https://App.Uniswap.org/swap?inputCurrency=ETH#x")).toEqual({
      ok: true,
      host: "app.uniswap.org",
    });
    expect(hostFromInput("  metamask.io  ")).toEqual({ ok: true, host: "metamask.io" });
    expect(hostFromInput("example.com:8080/path")).toEqual({ ok: true, host: "example.com" });
  });

  it("turns look-alike letters into their punycode form, as browsers do", () => {
    const r = hostFromInput("https://uniswаp.org"); // Cyrillic "а"
    expect(r.ok && r.host.startsWith("xn--")).toBe(true);
  });

  it("refuses non-web links and things that aren't site names", () => {
    expect(hostFromInput("")).toEqual({ ok: false, error: "empty" });
    expect(hostFromInput("ipfs://bafy")).toEqual({ ok: false, error: "scheme" });
    expect(hostFromInput("javascript:alert(1)")).toEqual({ ok: false, error: "scheme" });
    expect(hostFromInput("hello world")).toEqual({ ok: false, error: "invalid" });
    expect(hostFromInput("localhost")).toEqual({ ok: false, error: "invalid" });
    expect(hostFromInput("x".repeat(2_001))).toEqual({ ok: false, error: "too-long" });
  });

  it("accepts a bare IP address", () => {
    expect(hostFromInput("http://192.168.1.10/claim")).toEqual({ ok: true, host: "192.168.1.10" });
  });
});

describe("domain helpers", () => {
  it("lists the host and its parents down to two labels", () => {
    expect(hostAndParents("a.b.example.com")).toEqual(["a.b.example.com", "b.example.com", "example.com"]);
    expect(hostAndParents("example.com")).toEqual(["example.com"]);
  });

  it("measures edit distance, stopping early past the limit", () => {
    expect(editDistance("metamask.io", "metamaks.io")).toBe(2);
    expect(editDistance("metamask.io", "metamasq.io")).toBe(1);
    expect(editDistance("abc", "abcdef", 1)).toBe(2);
  });

  it("finds near-copies of famous sites but not the site itself", () => {
    const famous = ["metamask.io", "launchpad.ethereum.org"];
    expect(lookalikeOf("metamasq.io", famous, 1)).toBe("metamask.io");
    expect(lookalikeOf("app.metamasq.io", famous, 1)).toBe("metamask.io");
    expect(lookalikeOf("metamask.io", famous, 1)).toBeNull();
    expect(lookalikeOf("launchpad.etherium.org", famous, 1)).toBe("launchpad.ethereum.org");
    expect(lookalikeOf("example.com", famous, 1)).toBeNull();
  });
});

describe("hostSignals (heuristic)", () => {
  it("flags a brand name outside its real site, free hosting, punycode and IPs", () => {
    expect(hostSignals("uniswap-claim-rewards.netlify.app")).toEqual([
      { kind: "openHost", host: "netlify.app" },
      { kind: "brand", brand: "uniswap", official: "uniswap.org" },
    ]);
    expect(hostSignals("xn--uniswp-ufg.org")).toContainEqual({ kind: "punycode" });
    expect(hostSignals("1.2.3.4")).toEqual([{ kind: "ip" }]);
  });

  it("says nothing about the real sites", () => {
    expect(hostSignals("app.uniswap.org")).toEqual([]);
    expect(hostSignals("metamask.io")).toEqual([]);
    expect(hostSignals("example.com")).toEqual([]);
  });
});

describe("siteVerdict", () => {
  const base = {
    host: "x.com",
    blocked: [],
    known: false,
    lookalike: null,
    signals: [],
    lists: { metamask: null, scamsniffer: null },
  };
  it("goes from the worst finding down, and never says safe", () => {
    expect(siteVerdict({ ...base, blocked: [{ source: "metamask", domain: "x.com" }], known: true })).toBe("blocked");
    expect(siteVerdict({ ...base, known: true })).toBe("known");
    expect(siteVerdict({ ...base, lookalike: "metamask.io" })).toBe("lookalike");
    expect(siteVerdict({ ...base, signals: [{ kind: "ip" }] })).toBe("caution");
    expect(siteVerdict(base)).toBe("unknown");
  });
});
