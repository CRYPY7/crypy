import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChain } from "@/config/chains";

const KEY = "a".repeat(64);
const net = vi.hoisted(() => ({ asked: [] as { url: string; method: string; params: Record<string, unknown> }[] }));
const answer = vi.hoisted(() => ({ fn: (() => new Response("{}")) as (method: string) => Response }));

vi.mock("@/server/env", async (original) => {
  const real = await original<{ serverEnv: Record<string, unknown> }>();
  const own: Record<string, unknown> = {
    BSC_RPC_URLS: [`https://rpc.ankr.com/bsc/${"a".repeat(64)}`],
    ETHERSCAN_API_KEY: undefined,
    BLOCKSCOUT_API_KEY: undefined,
  };
  return {
    serverEnv: new Proxy(real.serverEnv, {
      get: (target, key: string) => (key in own ? own[key] : target[key]),
    }),
  };
});
vi.mock("@/server/http/limit", () => ({
  limitedFetch: async (url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: Record<string, unknown> };
    net.asked.push({ url, method, params });
    return answer.fn(method);
  },
}));

import { runInBackground } from "@/server/background";
import { ankrTokenContracts, resetAnkrIndex } from "@/server/chains/evm/ankr-index";
import { getEvmBalances } from "@/server/chains/evm/balances";
import { explorerHistoryPage, explorerSources, resetExplorers } from "@/server/chains/evm/explorer-history";
import { recordUsage, resetUsage, usageSnapshot } from "@/server/chains/evm/providers";

const bsc = getChain("bsc")!;
const owner = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const other = "0x1111111111111111111111111111111111111111";
const tokenA = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8";
const tokenB = "0x55d398326f99059fF775485246999027B3197955";
const result = (value: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: value }));
const transfer = {
  fromAddress: other,
  toAddress: owner,
  contractAddress: tokenB,
  blockchain: "bsc",
  transactionHash: `0x${"2".repeat(64)}`,
  blockHeight: 90,
  logIndex: 4,
  timestamp: 1_700_000_100,
};
const usual = (method: string) => {
  if (method === "ankr_getAccountBalance")
    return result({
      assets: [
        { blockchain: "bsc", tokenType: "NATIVE", balanceRawInteger: "1" },
        { blockchain: "bsc", contractAddress: tokenA.toLowerCase(), balanceRawInteger: "999" },
        { blockchain: "bsc", contractAddress: tokenB, balanceRawInteger: "5" },
        { blockchain: "bsc", contractAddress: "javascript:alert(1)" },
        { blockchain: "base", contractAddress: tokenB, balanceRawInteger: "5" },
      ],
    });
  if (method === "ankr_getTransactionsByAddress") {
    const tx = { blockNumber: "0x64", timestamp: "0x6553f100", from: owner, to: other, value: "0x5", status: "0x1" };
    return result({
      transactions: [
        { ...tx, hash: `0x${"1".repeat(64)}` },
        { ...tx, hash: `0x${"3".repeat(64)}`, status: "0x0" },
      ],
    });
  }
  if (method === "ankr_getTokenTransfers")
    return result({
      transfers: [{ ...transfer, valueRawInteger: "7000", value: "0.7", tokenSymbol: "USDT", tokenDecimals: 18 }],
    });
  return result({ transfers: [{ ...transfer, logIndex: 5, value: "3", tokenId: "12", collectionSymbol: "NFT" }] });
};

beforeEach(() => {
  net.asked.length = 0;
  answer.fn = usual;
  resetAnkrIndex();
  resetExplorers();
  resetUsage();
});

describe("Ankr's index as the backup of Alchemy's", () => {
  it("lists a wallet's tokens with one call for every chain, and drops malformed addresses", async () => {
    expect((await ankrTokenContracts(bsc, owner)).tokens).toEqual([tokenA, tokenB]);
    expect((await ankrTokenContracts(getChain("base")!, owner)).tokens).toEqual([tokenB]);
    expect((await ankrTokenContracts(getChain("linea")!, owner)).tokens).toEqual([]);
    expect(net.asked).toHaveLength(1);
    expect(net.asked[0]!.url).toBe(`https://rpc.ankr.com/multichain/${KEY}`);
    expect(usageSnapshot().find((u) => u.provider === "ankr.com")).toMatchObject({ requests: 1, units: 700 });
  });

  it("balances: the tokens come from the index, the amounts from the chain", async () => {
    const client = {
      getBalance: async () => 1n,
      multicall: async ({ contracts }: { contracts: { address: string; functionName: string }[] }) =>
        contracts.map((c) =>
          c.functionName === "balanceOf"
            ? { status: "success", result: c.address === tokenA ? 42n : 0n }
            : { status: "failure", error: new Error("x") },
        ),
    };
    const balances = await getEvmBalances(client as never, bsc, owner, null);
    expect(balances.coverage).toBe("full");
    expect(balances.tokens.map((t) => [t.address, t.balance.raw])).toEqual([[tokenA, "42"]]);
  });

  it("falls back to the well-known tokens when Ankr can't answer either", async () => {
    answer.fn = () => new Response("{}", { status: 429 });
    const client = {
      getBalance: async () => 1n,
      multicall: async ({ contracts }: { contracts: unknown[] }) =>
        contracts.map(() => ({ status: "success", result: 0n })),
    };
    expect((await getEvmBalances(client as never, bsc, owner, null)).coverage).toBe("common-only");
  });

  it("history: covers BNB Chain, skips failed transactions and says internal transfers are missing", async () => {
    expect(explorerSources("bsc")).toEqual(["ankr"]);
    const page = await explorerHistoryPage(bsc, owner, 100);
    expect(page).toMatchObject({ via: "ankr", internalComplete: false, next: null });
    expect(page.list.map((t) => [t.kind, t.direction, t.amount, t.block])).toEqual([
      ["coin", "out", "5", 100],
      ["token", "in", "7000", 90],
      ["nft", "in", "3", 90],
    ]);
    expect(net.asked[0]!.params).toMatchObject({ blockchain: ["bsc"], fromBlock: 0, toBlock: 100 });
  });

  it("history pages stop early enough in a minute to leave calls for token lists", async () => {
    for (let i = 0; i < 6; i++) await explorerHistoryPage(bsc, owner, null);
    await expect(explorerHistoryPage(bsc, owner, null)).rejects.toThrow("not available now");
    expect((await ankrTokenContracts(bsc, owner)).tokens).toHaveLength(2);
  });

  it("rests after a 429, never shows the key, and stays out of background work", async () => {
    answer.fn = () => new Response("{}", { status: 429 });
    const error = await ankrTokenContracts(bsc, owner).catch((e: Error) => e);
    expect(String(error)).toContain("429");
    expect(String(error)).not.toContain(KEY);
    answer.fn = usual;
    await expect(ankrTokenContracts(bsc, owner)).rejects.toThrow("not available now");
    resetAnkrIndex();
    await expect(runInBackground(() => ankrTokenContracts(bsc, owner))).rejects.toThrow("not available now");
    expect(net.asked).toHaveLength(1);
  });

  it("keeps 30% of Ankr's day for its ordinary node reads", async () => {
    const provider = { name: "ankr.com", kind: "extra" as const, url: "" };
    const limit = usageLimit();
    while ((usageSnapshot().find((u) => u.provider === "ankr.com")?.units ?? 0) < limit * 0.7)
      for (let i = 0; i < 500; i++) recordUsage(provider, "ankr_getAccountBalance");
    await expect(ankrTokenContracts(bsc, owner)).rejects.toThrow("not available now");
  });
});

function usageLimit(): number {
  recordUsage({ name: "ankr.com", kind: "extra", url: "" }, "eth_call");
  return usageSnapshot().find((u) => u.provider === "ankr.com")!.limit!;
}
