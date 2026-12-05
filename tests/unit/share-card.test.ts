/** F-237 shareable cards: real numbers and the check's date, never a "safe" verdict. */
import { describe, expect, it } from "vitest";
import { addressCardText, tokenCardText } from "@/lib/share/card-text";

const counts = { critical: 0, high: 0, medium: 0, low: 0, unchecked: 2 };
const ADDR = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";

describe("share card text", () => {
  it("a token card names the level, the counts and the date", () => {
    const c = tokenCardText({
      symbol: "CAKE",
      chainName: "BNB Chain",
      address: ADDR,
      level: "serious",
      counts: { ...counts, critical: 2 },
      checkedAt: "2026-12-05T06:30:00.000Z",
    });
    expect(c.headline).toBe("Serious risks found");
    expect(c.tone).toBe("danger");
    expect(c.title).toBe("CAKE 0x0e09…ce82");
    expect(c.facts[0]).toEqual({ label: "Critical", value: "2" });
    expect(c.footer).toContain("2026-12-05 06:30 UTC");
  });

  it("never says safe, whatever the result", () => {
    for (const level of ["serious", "risks", "warnings", "none-found"] as const) {
      const c = tokenCardText({
        symbol: "X",
        chainName: "Ethereum",
        address: ADDR,
        level,
        counts,
        checkedAt: "2026-12-05T00:00:00Z",
      });
      expect(`${c.headline} ${c.facts.map((f) => f.label).join(" ")}`).not.toMatch(/\bsafe\b/i);
    }
    const clean = addressCardText({
      address: ADDR,
      chains: 3,
      approvals: 0,
      attention: 0,
      malicious: 0,
      unlimited: 0,
      checkedAt: "2026-12-05T00:00:00Z",
    });
    expect(clean.headline).toBe("No approvals needing attention found");
    expect(clean.headline).not.toMatch(/\bsafe\b/i);
  });

  it("a wallet card leads with approvals to scam contracts, then those needing attention", () => {
    const base = { address: ADDR, chains: 2, approvals: 9, unlimited: 4, checkedAt: "2026-12-05T00:00:00Z" };
    expect(addressCardText({ ...base, attention: 3, malicious: 1 }).headline).toBe(
      "1 approval to known scam contracts",
    );
    expect(addressCardText({ ...base, attention: 3, malicious: 0 }).headline).toBe("3 approvals need attention");
    expect(addressCardText({ ...base, attention: 3, malicious: 0 }).tone).toBe("warning");
  });
});
