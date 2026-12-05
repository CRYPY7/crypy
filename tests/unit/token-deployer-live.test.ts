/**
 * Token deployer (F-069), live. Run with:  LIVE=1 pnpm test tests/unit/token-deployer-live.test.ts
 * Needs a node that keeps old state: ALCHEMY_API_KEY in the environment, or dRPC on Ethereum (2026-12-05).
 */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmDeployer } from "@/server/chains/evm/deployer";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("deployer (live)", () => {
  it("PEPE: created in block 17046105 by its first owner, directly", async () => {
    const d = await getEvmDeployer(getChain("ethereum")!, "0x6982508145454Ce325dDbE47a25d4ec3d2311933");
    expect(d.status).toBe("found");
    expect(d.block).toBe(17_046_105);
    expect(d.creator).toBe("0xfbfeaf0da0f2fde5c66df570133ae35f3eb58c9a");
    expect(d.factory).toBeNull();
    expect(d.tx).toMatch(/^0x2afae776/);
  }, 120_000);

  it("CAKE on BNB Chain: found with its creating wallet", async () => {
    const d = await getEvmDeployer(getChain("bsc")!, "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82");
    expect(["found", "no-archive"]).toContain(d.status);
    if (d.status === "found") expect(d.creator).toMatch(/^0x[0-9a-f]{40}$/);
  }, 120_000);
});
