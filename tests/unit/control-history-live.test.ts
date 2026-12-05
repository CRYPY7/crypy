/**
 * Owner and upgrade history (F-063), live (real nodes). Run with:  LIVE=1 pnpm test tests/unit/control-history-live.test.ts
 * Without an Alchemy key the old-state reads go to a free node that answered the probe (dRPC on Ethereum, 2026-12-04).
 */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmControlHistory } from "@/server/chains/evm/control-history";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("control history (live)", () => {
  it("PEPE: first owner at creation, then renounced", async () => {
    const h = await getEvmControlHistory(getChain("ethereum")!, "0x6982508145454Ce325dDbE47a25d4ec3d2311933");
    expect(h.current.owner).toBe("0x0000000000000000000000000000000000000000");
    expect(["full", "partial", "recent"]).toContain(h.coverage);
    if (h.coverage === "full") {
      expect(h.changes.map((c) => c.kind)).toEqual(["owner", "owner"]);
      expect(h.changes[0]).toMatchObject({
        to: "0x0000000000000000000000000000000000000000",
        event: "OwnershipTransferred",
      });
      expect(h.changes[1]!.from).toBeNull();
    }
  }, 120_000);

  it("USDC: implementation and admin traced through the ZeppelinOS slots", async () => {
    const h = await getEvmControlHistory(getChain("ethereum")!, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
    expect(h.current.implementation).not.toBeNull();
    if (h.coverage !== "recent") {
      const upgrades = h.changes.filter((c) => c.kind === "implementation" && c.from !== null);
      expect(upgrades.length).toBeGreaterThan(0);
      expect(upgrades.some((c) => c.event === "Upgraded" && c.tx)).toBe(true);
      // USDC's OwnershipTransferred keeps both addresses in the data (not indexed).
      expect(h.changes.some((c) => c.kind === "owner" && c.event === "OwnershipTransferred")).toBe(true);
    }
  }, 120_000);
});
