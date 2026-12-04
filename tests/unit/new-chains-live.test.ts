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
import { getOnchainPrices } from "@/server/chains/evm/prices";
import { findPools, readPools } from "@/server/chains/evm/security/pools";
import { runTradeTest } from "@/server/chains/evm/security/trade";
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

  // Exchange designs added 2026-12-04 (Solidly pairs, Slipstream and Etherex CL, Nile, Algebra): each one alone must
  // find its pools, price them and run the whole trade test.
  const designs: [string, string, string, string][] = [
    ["optimism", "VELO", "0x9560e827aF36c94D2Ac33a39bCE1Fe78631088Db", "Velodrome"],
    ["optimism", "OP", "0x4200000000000000000000000000000000000042", "Velodrome Slipstream"],
    ["base", "AERO", "0x940181a94A35A4569E4529A3CDfB74e38FD98631", "Aerodrome"],
    ["base", "cbETH", "0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22", "Aerodrome Slipstream"],
    ["linea", "WBTC", "0x3aAB2285ddcDdaD8edf438C1bAB47e1a9D05a9b4", "Etherex"],
    ["linea", "ezETH", "0x2416092f143378750bb29b79eD961ab195CcEea5", "Nile"],
    ["linea", "WBTC", "0x3aAB2285ddcDdaD8edf438C1bAB47e1a9D05a9b4", "Lynex"],
    ["linea", "LINEA", "0x1789e0043623282D5DCc7F213d703C6D8BAfBB04", "Etherex legacy"],
    ["linea", "WBTC", "0x3aAB2285ddcDdaD8edf438C1bAB47e1a9D05a9b4", "Lynex legacy"],
  ];
  for (const [key, symbol, token, dex] of designs)
    it(`${key}: ${symbol} on ${dex} alone: pools found, bought, sent and sold without tax`, async () => {
      const chain = getChain(key)!;
      const client = getEvmClient(chain);
      const pools = (await findPools(client, chain.key, token)).filter((p) => p.dex.name === dex);
      expect(pools.length).toBeGreaterThan(0);
      const readings = await readPools(client, token, pools);
      expect(readings.some((r) => r.quoteReserve > 0n && r.tokenReserve > 0n)).toBe(true);
      const native = (await getOnchainPrices(client, chain, [])).native?.usd ?? null;
      const trade = await runTradeTest(client, chain.key, token, readings, chain.nativeSymbol, native, () => "USD");
      expect(trade).toMatchObject({ outcome: "ok", buyTax: 0, sellTax: 0, transferTax: 0 });
      expect(trade.venue?.dex).toBe(dex);
    }, 120_000);

  it("prices tokens that trade only on the new designs (VELO, Linea's ETH tokens)", async () => {
    for (const [key, token] of [
      ["optimism", "0x9560e827aF36c94D2Ac33a39bCE1Fe78631088Db"],
      ["linea", "0x3aAB2285ddcDdaD8edf438C1bAB47e1a9D05a9b4"],
      ["linea", "0x1Bf74C010E6320bab11e2e5A532b5AC15e0b8aA6"],
    ] as const) {
      const chain = getChain(key)!;
      const prices = await getOnchainPrices(getEvmClient(chain), chain, [{ address: token, decimals: null }]);
      expect(prices.tokens.get(token.toLowerCase())?.usd ?? 0, `${key} ${token}`).toBeGreaterThan(0);
    }
  }, 120_000);
});
