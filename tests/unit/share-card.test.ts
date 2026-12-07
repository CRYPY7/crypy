/** F-237 shareable cards: real numbers and the check's date, never a "safe" verdict. */
import { describe, expect, it } from "vitest";
import { addressCardText, compact, createdTokenCardText, lockCardText, tokenCardText } from "@/lib/share/card-text";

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

  it("a created-token card states the type, supply, owner and Sourcify match, never a verdict", () => {
    const base = {
      symbol: "MOON",
      chainName: "BNB Chain",
      testnet: false,
      address: ADDR,
      kind: "standard" as const,
      supply: 1_000_000_000,
      owner: null,
      tradingOpen: null,
      sourcify: "verified" as const,
      checkedAt: "2026-12-07T10:00:00Z",
    };
    const c = createdTokenCardText(base);
    expect(c.eyebrow).toBe("Made with CRYPY Token Creator · BNB Chain");
    expect(c.headline).toBe("Standard token (no tax)");
    expect(c.facts).toEqual([
      { label: "Supply", value: "1B" },
      { label: "Owner", value: "Renounced" },
      { label: "Source code", value: "Sourcify match" },
    ]);
    expect(c.footer).toContain("2026-12-07 10:00 UTC");
    expect(c.footer).not.toContain("Test network");
    const tax = createdTokenCardText({ ...base, kind: "tax", tradingOpen: false, owner: ADDR, sourcify: "pending" });
    expect(tax.headline).toBe("Tax token · trading not open yet");
    expect(tax.facts[1]!.value).toBe("0x0e09…ce82");
    // "Verified" is only ever the Sourcify match.
    expect(tax.facts[2]!.value).toBe("Not matched yet");
    expect(createdTokenCardText({ ...base, testnet: true }).footer).toMatch(/^Test network/);
    for (const card of [c, tax])
      expect([card.headline, ...card.facts.map((f) => f.value)].join(" ")).not.toMatch(/\bsafe\b|audited/i);
  });

  it("a lock card shows what is still locked and until when", () => {
    const base = {
      id: "7",
      title: "MOON/WBNB LP",
      chainName: "BNB Chain",
      testnet: false,
      status: "locked" as const,
      remaining: 1234.5,
      share: "52.5%",
      endTime: Date.parse("2027-06-01T00:00:00Z") / 1000,
      gradual: false,
      checkedAt: "2026-12-07T10:00:00Z",
    };
    const c = lockCardText(base);
    expect(c.eyebrow).toBe("Token lock #7 · BNB Chain");
    expect(c.headline).toBe("Locked until 2027-06-01");
    expect(c.tone).toBe("neutral");
    expect(c.facts).toEqual([
      { label: "Still locked", value: "1.23K" },
      { label: "Of supply", value: "52.5%" },
      { label: "Unlock date", value: "2027-06-01" },
    ]);
    expect(lockCardText({ ...base, status: "unlocked" }).tone).toBe("warning");
    expect(lockCardText({ ...base, status: "closed" }).headline).toBe("Lock ended: everything withdrawn");
    expect(lockCardText({ ...base, gradual: true }).facts[2]!.label).toBe("Fully unlocked");
    for (const status of ["locked", "unlocking", "unlocked", "closed"] as const)
      expect(lockCardText({ ...base, status }).headline).not.toMatch(/\bsafe\b|audited/i);
  });

  it("compacts big numbers for the card boxes", () => {
    expect(compact(21_000_000)).toBe("21M");
    expect(compact(950)).toBe("950");
  });
});
