/** F-166 live: a Safe's owners, threshold, version and nonce read on-chain (LIVE=1). */
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { getEvmSafe } from "@/server/chains/evm/safe";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("Safe multisig (live)", () => {
  it("reads the ENS multisig on Ethereum", async () => {
    const safe = await getEvmSafe(getChain("ethereum")!, "0xCF60916b6CB4753f58533808fA610FcbD4098Ec0");
    console.log(JSON.stringify(safe));
    expect(safe).not.toBeNull();
    expect(safe!.owners.length).toBeGreaterThanOrEqual(safe!.threshold);
    expect(safe!.version).toMatch(/^1\./);
    expect(BigInt(safe!.nonce)).toBeGreaterThan(0n);
  }, 60_000);

  it("a token and a wallet aren't Safes", async () => {
    const eth = getChain("ethereum")!;
    expect(await getEvmSafe(eth, "0xA0b86991c6218b36c1d19d4a2e9eB0cE3606eB48")).toBeNull();
    expect(await getEvmSafe(eth, "0x0000000000000000000000000000000000000001")).toBeNull();
  }, 60_000);
});
