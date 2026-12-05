/** F-193 live: tokens listed as evidence for a template match it through the adapter; a normal token doesn't (LIVE=1). */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { scamTemplates } from "@/config/scam-templates";
import { matchTemplate } from "@/lib/security/scam-clone";
import { evmAdapter } from "@/server/chains/evm/adapter";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("Scam-clone detector (live)", () => {
  it("each template's first evidence token matches its own template", async () => {
    for (const t of scamTemplates) {
      const e = t.evidence[0]!;
      const fp = await evmAdapter.getCodeFingerprint!(getChain(e.chain)!, e.token);
      expect(fp).not.toBe("no-code");
      expect(matchTemplate(fp === "no-code" ? null : fp, scamTemplates)?.id).toBe(t.id);
    }
  }, 90_000);

  it("the USDC token code (FiatToken implementation) matches nothing", async () => {
    const fp = await evmAdapter.getCodeFingerprint!(
      getChain("ethereum")!,
      "0x43506849d7c04f9138d1a2050bbf3a0c054402dd",
    );
    expect(fp === "no-code" ? null : matchTemplate(fp, scamTemplates)).toBeNull();
  }, 60_000);
});
