/**
 * Optimism, Avalanche and Linea (2026-12-04): the tools beyond balances, prices and token security (chains-live) on
 * real public nodes, without Alchemy. Run with:  LIVE=1 pnpm test tests/unit/new-chains-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { getAddress } from "viem";
import { getChain } from "@/config/chains";
import { PERMIT2, knownContractsFor, knownSpenders } from "@/config/known-contracts";
import { evmAdapter } from "@/server/chains/evm/adapter";
import { getEvmClient } from "@/server/chains/evm/providers";
import { previewTransaction } from "@/server/tx-preview/service";

vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";
const KEYS = ["optimism", "avalanche", "linea"] as const;
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
/** Each chain's main USDC. */
const USDC = {
  optimism: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
  avalanche: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
  linea: "0x176211869cA2b568f2A7D4EE941E073a821EE1ff",
} as const;

describe.skipIf(!live)("Optimism, Avalanche, Linea (live)", () => {
  for (const key of KEYS) {
    const chain = getChain(key)!;

    it(`${key}: every named contract has code, and Permit2 is among the checked spenders`, async () => {
      const client = getEvmClient(chain);
      expect(knownSpenders(key)).toContain(PERMIT2);
      const listed = knownContractsFor(key);
      const codes = await Promise.all(listed.map((a) => client.getCode({ address: getAddress(a) })));
      listed.forEach((a, i) => expect((codes[i] ?? "0x").length, a).toBeGreaterThan(2));
    }, 90_000);

    it(`${key}: approvals of a real wallet are read, and each one shown is non-zero`, async () => {
      const facts = await evmAdapter.getApprovals!(chain, VITALIK, [USDC[key]]);
      expect(facts.sources.knownSpenders).toBe(true);
      for (const a of facts.approvals) if (a.kind !== "nft-all") expect(BigInt(a.allowance!)).toBeGreaterThan(0n);
    }, 120_000);

    it(`${key}: recent token transfers come from the chain itself without Alchemy`, async () => {
      // Without Alchemy: the last few hours of the held token's transfers, from the chain (may be none).
      const page = await evmAdapter.getActivity!(chain, VITALIK, null, [USDC[key]]);
      expect(["recent", "history"]).toContain(page.chain.source);
      for (const t of page.transfers)
        expect([t.from, t.to].map((x) => x.toLowerCase())).toContain(VITALIK.toLowerCase());
    }, 120_000);

    it(`${key}: a recent transaction is explained, with its fee`, async () => {
      const client = getEvmClient(chain);
      const block = await client.getBlock({ blockTag: "latest", includeTransactions: true });
      const tx = block.transactions.find((t) => typeof t !== "string" && (t.type as string) !== "deposit" && t.to);
      expect(tx).toBeDefined();
      const details = await evmAdapter.getTransactionDetails!(chain, (tx as { hash: `0x${string}` }).hash);
      expect(details).not.toBeNull();
      expect(BigInt(details!.fee!)).toBeGreaterThan(0n);
    }, 90_000);
  }

  for (const key of ["optimism", "linea"] as const)
    it(`${key}: Transaction Preview shows a plain coin send`, async () => {
      const p = await previewTransaction(getChain(key)!, {
        from: VITALIK,
        to: "0x000000000000000000000000000000000000dEaD",
        value: 10n ** 12n,
        data: "0x",
        gas: null,
        delegation: false,
      });
      expect(p.status).toBe("success");
      expect(p.changes).toEqual([
        expect.objectContaining({ token: "native", direction: "out", amount: "1000000000000", symbol: "ETH" }),
      ]);
    }, 60_000);

  it("avalanche: Transaction Preview isn't offered (its free nodes don't simulate)", () => {
    expect(getChain("avalanche")!.capabilities.simulate).toBe(false);
  });
});
