/**
 * Contract Reader, ENS and verified-ABI live checks (Sourcify and real nodes). Run with:
 *   LIVE=1 pnpm test tests/unit/contract-reader-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { getChain } from "@/config/chains";
import { decodeWithAbi, isRead, outputFields, signatureOf } from "@/lib/contracts/abi";
import { getEvmClient } from "@/server/chains/evm/providers";
import { contractAbi } from "@/server/contracts/abi";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";
const eth = getChain("ethereum")!;
const bsc = getChain("bsc")!;
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

describe.skipIf(!live)("contract reader (live)", () => {
  it("follows USDC's proxy to its current, verified implementation", async () => {
    const found = await contractAbi(eth, USDC);
    expect(found.status).toBe("verified");
    if (found.status !== "verified") return;
    expect(found.proxy?.verified).toBe(true);
    expect(found.proxy?.name).toMatch(/FiatToken/);
    const names = found.abi.functions.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(["balanceOf", "decimals", "transfer", "upgradeTo"]));
    const decimals = found.abi.functions.find((f) => signatureOf(f) === "decimals()")!;
    const value = await getEvmClient(eth).readContract({ address: USDC, abi: [decimals], functionName: "decimals" });
    expect(outputFields(decimals, value)).toEqual([
      { name: "decimals", type: "uint8", value: { kind: "number", value: "6" } },
    ]);
    // F-024: a real transfer call decodes with the verified ABI.
    const data = `0xa9059cbb000000000000000000000000${VITALIK.slice(2).toLowerCase()}${1_000_000n.toString(16).padStart(64, "0")}`;
    expect(decodeWithAbi(data, found.abi.functions)).toMatchObject({
      status: "decoded",
      signature: "transfer(address,uint256)",
    });
  }, 30_000);

  it("reads a plain verified contract on BNB Chain, and reports an unverified one", async () => {
    const found = await contractAbi(bsc, USDT_BSC);
    expect(found).toMatchObject({ status: "verified", proxy: null });
    if (found.status === "verified") expect(found.abi.functions.filter(isRead).length).toBeGreaterThan(5);
    expect(await contractAbi(bsc, "0x000000000000000000000000000000000000dEaD")).toMatchObject({
      status: "not-verified",
      proxy: null,
    });
  }, 30_000);

  it("resolves vitalik.eth both ways", async () => {
    const { ensAddressOf, ensNameOf } = await import("@/server/services/ens");
    expect(await ensAddressOf("Vitalik.eth")).toEqual({ status: "found", name: "vitalik.eth", address: VITALIK });
    expect(await ensNameOf(VITALIK)).toBe("vitalik.eth");
    expect((await ensAddressOf("no-such-name-crypy-test-2026.eth")).status).toBe("not-found");
  }, 30_000);
});
