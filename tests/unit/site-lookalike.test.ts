import { describe, expect, it } from "vitest";
import { lookalikeDiff } from "@/lib/site-check/lookalike";
import { siteVerdict } from "@/lib/site-check/domain";

const marked = (segs: { text: string; kind: string }[]) =>
  segs.map((s) => (s.kind === "diff" ? `[${s.text}]` : s.text)).join("");

describe("lookalikeDiff", () => {
  it("spots two swapped letters", () => {
    const d = lookalikeDiff("metamaks.io", "metamask.io");
    expect(d.trick).toBe("swap");
    expect(marked(d.copy)).toBe("metama[ks].io");
    expect(marked(d.real)).toBe("metama[sk].io");
  });

  it("spots a letter left out", () => {
    const d = lookalikeDiff("uniswp.org", "uniswap.org");
    expect(d.trick).toBe("missing");
    expect(marked(d.copy)).toBe("uniswp.org");
    expect(marked(d.real)).toBe("unisw[a]p.org");
  });

  it("spots a letter added, keeping subdomains plain", () => {
    const d = lookalikeDiff("app.uniiswap.org", "uniswap.org");
    expect(d.trick).toBe("extra");
    expect(marked(d.copy)).toMatch(/^app\.uni?\[i\]i?swap\.org$/);
    expect(d.copy[0]!.kind).toBe("same");
    expect(d.copy[0]!.text.startsWith("app.")).toBe(true);
  });

  it("spots a changed letter", () => {
    const d = lookalikeDiff("metamasq.io", "metamask.io");
    expect(d.trick).toBe("replace");
    expect(marked(d.copy)).toBe("metamas[q].io");
    expect(marked(d.real)).toBe("metamas[k].io");
  });

  it("calls more than one change several", () => {
    expect(lookalikeDiff("netamasq.io", "metamask.io").trick).toBe("several");
  });
});

describe("siteVerdict with the domain age", () => {
  const base = {
    host: "x.com",
    blocked: [],
    known: false,
    lookalike: null,
    signals: [],
    lists: { metamask: null, scamsniffer: null },
  };
  it("a new domain is a reason for care, an old one isn't", () => {
    expect(siteVerdict({ ...base, age: { status: "found", registered: "2026-12-01T00:00:00Z", days: 8 } })).toBe(
      "caution",
    );
    expect(siteVerdict({ ...base, age: { status: "found", registered: "2016-12-01T00:00:00Z", days: 3650 } })).toBe(
      "unknown",
    );
    expect(siteVerdict({ ...base, age: { status: "unknown" } })).toBe("unknown");
  });
  it("a blocklist hit still wins", () => {
    expect(
      siteVerdict({
        ...base,
        blocked: [{ source: "metamask", domain: "x.com" }],
        age: { status: "found", registered: "2026-12-01T00:00:00Z", days: 8 },
      }),
    ).toBe("blocked");
  });
});

describe("domain age helpers", () => {
  it("asks RDAP about the registrable name only, and skips free hosting, IPs and two-part endings", async () => {
    const { registrableDomain } = await import("@/lib/site-check/domain");
    expect(registrableDomain("app.uniswap.org")).toBe("uniswap.org");
    expect(registrableDomain("claim.netlify.app")).toBeNull();
    expect(registrableDomain("1.2.3.4")).toBeNull();
    expect(registrableDomain("shop.example.co.uk")).toBeNull();
  });

  it("reads the registration event of an RDAP answer", async () => {
    const { registrationDate } = await import("@/server/security/domain-age");
    expect(
      registrationDate({
        events: [
          { eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" },
          { eventAction: "registration", eventDate: "2018-11-26T05:33:07.549Z" },
        ],
      }),
    ).toBe("2018-11-26T05:33:07.549Z");
    expect(registrationDate({ events: [] })).toBeNull();
    expect(registrationDate("junk")).toBeNull();
  });
});
