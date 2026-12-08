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
