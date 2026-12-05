/** F-193 scam-clone check: the code fingerprint ignores metadata, addresses and immutables; template matching. */
import { describe, expect, it } from "vitest";
import { scamTemplates } from "@/config/scam-templates";
import { blankWideConstants, codeFingerprint, stripMetadata } from "@/lib/security/code-fingerprint";
import { type ScamTemplate, matchTemplate } from "@/lib/security/scam-clone";

const body = "5b".repeat(1200); // JUMPDESTs: enough code to compare
const metadata = (seed: string) => {
  // a2 64 "ipfs" 58 22 <34 bytes> 64 "solc" 43 <3 bytes> → 0x0033 long
  const map = `a264697066735822${seed.repeat(34)}64736f6c6343000814`;
  return map + (map.length / 2).toString(16).padStart(4, "0");
};
const code = (addr: string, imm: string, small = "01", seed = "11") =>
  `0x60${small}73${addr}7f${imm}${body}${metadata(seed)}`;

describe("code fingerprint", () => {
  it("strips the Solidity metadata", () => {
    const c = code("aa".repeat(20), "bb".repeat(32));
    expect(stripMetadata(c)).toBe(c.slice(2, c.length - metadata("11").length));
    expect(stripMetadata("0x6001")).toBe("6001");
  });

  it("blanks addresses and 32-byte values but keeps small constants and the opcodes", () => {
    expect(blankWideConstants(`60ff73${"aa".repeat(20)}00`)).toBe(`60ff73${"00".repeat(20)}00`);
    expect(blankWideConstants(`7f${"cd".repeat(32)}`)).toBe(`7f${"00".repeat(32)}`);
    // A PUSH20 opcode inside push data isn't read as an opcode.
    expect(blankWideConstants(`6173aa00`)).toBe("6173aa00");
  });

  it("the same template with another owner, router, immutables and metadata has the same fingerprint", () => {
    const a = codeFingerprint(code("aa".repeat(20), "bb".repeat(32), "01", "11"));
    const b = codeFingerprint(code("cc".repeat(20), "dd".repeat(32), "01", "22"));
    const other = codeFingerprint(code("aa".repeat(20), "bb".repeat(32), "02", "11"));
    expect(a).not.toBeNull();
    expect(a!.hash).toBe(b!.hash);
    expect(other!.hash).not.toBe(a!.hash);
  });

  it("no code, or code too small to compare", () => {
    expect(codeFingerprint("0x")).toBeNull();
    expect(codeFingerprint(null)).toBeNull();
    expect(codeFingerprint(`0x363d3d373d3d3d363d73${"aa".repeat(20)}5af43d82803e903d91602b57fd5bf3`)).toBeNull();
  });
});

describe("template matching", () => {
  const fp = codeFingerprint(code("aa".repeat(20), "bb".repeat(32)))!;
  const template: ScamTemplate = {
    id: "tpl-test",
    fingerprint: fp.hash,
    size: fp.size,
    flaggedTokens: 3,
    firstSeen: "2026-12-05",
    evidence: [],
  };
  it("matches only the same fingerprint", () => {
    expect(matchTemplate(fp, [template])?.id).toBe("tpl-test");
    expect(matchTemplate({ ...fp, hash: "0x00" }, [template])).toBeNull();
    expect(matchTemplate(null, [template])).toBeNull();
  });

  it("every listed template carries evidence: honeypot flags with provider and date", () => {
    for (const t of scamTemplates) {
      expect(t.fingerprint).toMatch(/^0x[0-9a-f]{64}$/);
      expect(t.flaggedTokens).toBeGreaterThanOrEqual(2);
      expect(t.evidence.length).toBeGreaterThanOrEqual(2);
      for (const e of t.evidence) {
        expect(e.token).toMatch(/^0x[0-9a-f]{40}$/);
        expect(e.checks.some((c) => c.provider === "honeypot.is" && c.honeypot)).toBe(true);
        for (const c of e.checks) expect(c.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
});
