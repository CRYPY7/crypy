/**
 * Tron live (LIVE=1): each provider answers on its own, the common-token list holds real TRC-20 tokens, and the
 * adapter's search lookups work on real data.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
/** A confirmed transaction (2026-12-08). */
const TX = "1b831cd9ae122bd3ec3d86d3f208510cd67504b129e725bd07a6918f1570b009";

describe.skipIf(process.env.LIVE !== "1")("Tron (live)", () => {
  it("every JSON-RPC provider answers with Tron's chain id", async () => {
    const { createPublicClient } = await import("viem");
    const { tron } = await import("@/config/tron");
    const { tronJsonRpcProviders } = await import("@/server/chains/tron/providers");
    const { meteredHttp } = await import("@/server/chains/evm/providers");
    for (const provider of tronJsonRpcProviders(tron)) {
      const client = createPublicClient({ transport: meteredHttp(provider, 10_000) });
      // TronGrid without a key is limited to a small shared budget a second and often answers 429 (as its docs warn):
      // it is last in the rotation, so it may refuse here.
      const id = await client.getChainId().catch((error: Error) => {
        if (provider.name === "public:trongrid.io") return (console.log("TronGrid refused:", error.message), null);
        throw error;
      });
      if (id !== null) expect(id, provider.name).toBe(728126428);
    }
  }, 60_000);

  it("Tron's HTTP API answers and the head moves", async () => {
    const { tron } = await import("@/config/tron");
    const { tronAdapter } = await import("@/server/chains/tron/adapter");
    const head = await tronAdapter.getHead(tron);
    console.log(head);
    expect(Number(head.blockNumber)).toBeGreaterThan(88_000_000);
  }, 60_000);

  it("the common tokens are TRC-20 tokens with the expected symbols", async () => {
    const { tron } = await import("@/config/tron");
    const { getTronClient } = await import("@/server/chains/tron/providers");
    const { readTronToken } = await import("@/server/chains/tron/adapter");
    const client = getTronClient(tron);
    const expected = ["USDT", "USDC", "USDD", "WTRX", "BTT", "JST", "SUN", "WIN", "TUSD", "sTRX"];
    const found = [];
    for (const address of tron.commonTokens) found.push((await readTronToken(client, address))?.symbol);
    console.log(found);
    expect(found).toEqual(expected);
  }, 120_000);

  it("USDT's contract is a token; the transaction is found and confirmed", async () => {
    const { tron } = await import("@/config/tron");
    const { tronAdapter } = await import("@/server/chains/tron/adapter");
    const usdt = await tronAdapter.lookupAddress(tron, USDT);
    expect(usdt).toMatchObject({ chain: "tron", kind: "token", token: { symbol: "USDT", decimals: 6 } });
    const tx = await tronAdapter.lookupTransaction(tron, TX);
    console.log(tx);
    expect(tx).toMatchObject({ hash: TX, status: "success" });
    expect(tx!.from).toMatch(/^T/);
  }, 60_000);
});

describe.skipIf(process.env.LIVE !== "1")("Tron accounts (live)", () => {
  it("an exchange wallet: TRX, resources and USDT among its TRC-20 tokens", async () => {
    const { tron } = await import("@/config/tron");
    const { getTronAccount } = await import("@/server/chains/tron/account");
    const account = await getTronAccount(tron, "TV6MuMXfmLbBqPZvBHdwFsDnQeVfnmiuSi");
    console.log(
      account.balances.native,
      account.balances.coverage,
      account.balances.tokens.slice(0, 5).map((t) => [t.info?.symbol, t.balance.raw]),
      account.resources,
    );
    expect(account.resources.activated).toBe(true);
    expect(BigInt(account.balances.native.raw)).toBeGreaterThan(0n);
    const usdt = account.balances.tokens.find((t) => t.address === "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
    expect(usdt?.info).toMatchObject({ symbol: "USDT", decimals: 6 });
    // USDT is listed first (common tokens lead).
    expect(account.balances.tokens[0]!.address).toBe(usdt!.address);
  }, 120_000);

  it("an address Tron never activated holds nothing", async () => {
    const { tron } = await import("@/config/tron");
    const { tronFromHex } = await import("@/lib/chains/tron-address");
    const { getTronAccount } = await import("@/server/chains/tron/account");
    const account = await getTronAccount(tron, tronFromHex("13".repeat(20)));
    expect(account.resources.activated).toBe(false);
    expect(account.balances.native.raw).toBe("0");
    expect(account.balances.tokens).toEqual([]);
  }, 60_000);
});

describe.skipIf(process.env.LIVE !== "1")("Tron prices (live)", () => {
  it("SunSwap v2's router wraps TRX as WTRX, and TRX, USDT and JST get prices", async () => {
    const { parseAbi } = await import("viem");
    const { tron } = await import("@/config/tron");
    const { tronFromHex, tronToEvmHex } = await import("@/lib/chains/tron-address");
    const { getTronClient } = await import("@/server/chains/tron/providers");
    const { getTronPrices } = await import("@/server/chains/tron/prices");
    const weth = await getTronClient(tron).readContract({
      address: tronToEvmHex(tron.sunswapV2.router),
      abi: parseAbi(["function WETH() view returns (address)"]),
      functionName: "WETH",
    });
    const wtrx = tron.quotes.find((q) => q.role === "wrapped-native")!.address;
    expect(tronFromHex(weth)).toBe(wtrx);

    const JST = "TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9";
    const prices = await getTronPrices(tron, [
      { address: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", decimals: 6 },
      { address: JST, decimals: 18 },
    ]);
    console.log(prices.native, [...prices.tokens]);
    expect(prices.native!.usd).toBeGreaterThan(0.01);
    expect(prices.native!.usd).toBeLessThan(10);
    expect(prices.native!.depthUsd).toBeGreaterThan(100_000);
    expect(prices.tokens.get("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")!.usd).toBe(1);
    expect(prices.tokens.get(JST)!.usd).toBeGreaterThan(0);
  }, 120_000);
});

describe.skipIf(process.env.LIVE !== "1")("Tron transactions (live)", () => {
  it("a confirmed contract call: success, cost, and USDT transfers named from the token registry", async () => {
    vi.doMock("@/server/tokens/registry", async (original) => ({
      ...(await original<typeof import("@/server/tokens/registry")>()),
      // No database in unit tests: ask the contracts directly.
      tokenDetails: async (_chain: string, hexes: string[], read: (h: string[]) => Promise<unknown>) => read(hexes),
    }));
    const { tron } = await import("@/config/tron");
    const { getTronTx } = await import("@/server/chains/tron/tx");
    const tx = (await getTronTx(tron, TX))!;
    expect(tx).toMatchObject({ status: "success", type: "TriggerSmartContract", call: true, blockNumber: "88689181" });
    expect(tx.fee.energyTotal).toBe(783679);
    expect(tx.transfers.length).toBeGreaterThan(0);
    expect(tx.transfers.some((m) => m.token === USDT)).toBe(true);
    expect(tx.tokens[USDT]).toMatchObject({ symbol: "USDT", decimals: 6 });
    expect(await getTronTx(tron, "ab".repeat(32))).toBeNull();
  }, 60_000);
});

describe.skipIf(process.env.LIVE !== "1")("Tron tokens (live)", () => {
  it("USDT counts as $1, JST is priced from a pool, and a wallet is not a token", async () => {
    const { tron } = await import("@/config/tron");
    const { getTronToken } = await import("@/server/chains/tron/token");
    const usdt = (await getTronToken(tron, USDT))!;
    expect(usdt.token).toMatchObject({ symbol: "USDT", decimals: 6 });
    expect(usdt.price).toMatchObject({ usd: 1, source: "stablecoin", depthUsd: null });
    const jst = (await getTronToken(tron, "TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9"))!;
    expect(jst.token?.symbol).toBe("JST");
    expect(jst.price?.source).toBe("pool");
    expect(jst.price!.depthUsd).toBeGreaterThanOrEqual(5_000);
    expect(await getTronToken(tron, "TV6MuMXfmLbBqPZvBHdwFsDnQeVfnmiuSi")).toBeNull();
  }, 60_000);
});

describe.skipIf(process.env.LIVE !== "1")("Tron approvals (live)", () => {
  it("a wallet that approved USDT (2026-12-08): the pair is found and checked live", async () => {
    const { tron } = await import("@/config/tron");
    const { getTronApprovals } = await import("@/server/chains/tron/approvals");
    let report;
    try {
      report = await getTronApprovals(tron, "TLkDJLCW8mr222pLGfTnMxynpUEU34iUqV", 1);
    } catch (error) {
      // TronGrid without a key may refuse; that's what the page's "couldn't be read" note is for.
      console.warn("TronGrid refused", error);
      return;
    }
    console.log(report);
    expect(report.searched).toBeGreaterThan(0);
    expect(report.approvals.length + report.closed + report.unread).toBeGreaterThan(0);
  }, 60_000);
});
