/**
 * Transaction explainer part 2: protocol action names (F-034) and batch decoding (F-033), on real Ethereum mainnet
 * transactions saved as fixtures with `scripts/tx-fixture.mjs` (call data + receipt logs, unchanged).
 */
import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeFunctionData, parseAbiItem } from "viem";
import type { TxDetails, TxToken } from "@/lib/chains/types";
import { interpret } from "@/lib/tx/interpret";
import { decodeCallData } from "@/modules/tools/tx-decoder/decode";
import { decodeBatch } from "@/server/chains/evm/tx-batch";
import { parseTxLogs } from "@/server/chains/evm/tx-logs";
import universalRouter from "../fixtures/tx/universal-router-eth-swap.json";
import uniswapV3 from "../fixtures/tx/uniswap-v3-swap.json";
import oneInch from "../fixtures/tx/oneinch-v6-swap.json";
import aaveSupply from "../fixtures/tx/aave-v3-supply.json";
import aaveEth from "../fixtures/tx/aave-v3-deposit-eth.json";
import seaportBasic from "../fixtures/tx/seaport-basic-buy.json";
import seaportMany from "../fixtures/tx/seaport-buy-eth.json";
import seaportOffer from "../fixtures/tx/seaport-accept-offer.json";
import multicall3 from "../fixtures/tx/multicall3-aggregate3value.json";
import safeMultiSend from "../fixtures/tx/safe-multisend.json";
import acrossDeposit from "../fixtures/tx/across-deposit.json";
import baseBridge from "../fixtures/tx/base-bridge-deposit.json";

interface Fixture {
  chain: string;
  hash: string;
  block: number;
  status: string;
  from: string;
  to: string;
  value: string;
  input: string;
  logs: { address: string; topics: string[]; data: string; logIndex: number }[];
}

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const token = (address: string, symbol: string, decimals: number | null): [string, TxToken] => [
  address.toLowerCase(),
  { address, name: symbol, symbol, decimals },
];
const TOKENS: Record<string, TxToken> = Object.fromEntries([
  token(WETH, "WETH", 18),
  token("0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "USDC", 6),
  token("0xdac17f958d2ee523a2206206994597c13d831ec7", "USDT", 6),
  token("0x6b175474e89094c44da98b954eedeac495271d0f", "DAI", 18),
  token("0x2260fac5e5542a773aa44fbcfedf7c193bc2c599", "WBTC", 8),
  token("0xae78736cd615f374d3085123a210448e74fc6393", "rETH", 18),
]);

function txFrom(f: Fixture, over: Partial<TxDetails> = {}): TxDetails {
  const parsed = parseTxLogs(f.logs, WETH);
  return {
    chain: f.chain as TxDetails["chain"],
    hash: f.hash,
    status: f.status === "success" ? "success" : "reverted",
    blockNumber: String(f.block),
    from: f.from,
    to: f.to,
    timestamp: 1_790_000_000,
    confirmations: 100,
    finalized: true,
    nonce: 1,
    type: "eip1559",
    value: f.value,
    gasLimit: "500000",
    gasUsed: "200000",
    gasPrice: "1000000000",
    fee: "200000000000000",
    l1Fee: null,
    burnt: null,
    createdContract: null,
    toIsContract: true,
    input: { bytes: (f.input.length - 2) / 2, preview: f.input.slice(0, 4098), truncated: f.input.length > 4098 },
    call: decodeCallData(f.input),
    logCount: f.logs.length,
    otherEvents: 0,
    transfers: parsed.transfers,
    approvals: parsed.approvals,
    logsTruncated: false,
    tokens: TOKENS,
    revertReason: null,
    prices: {},
    pricesAtTx: null,
    technical: {
      chainId: 1,
      blockHash: null,
      index: 0,
      baseFee: null,
      priorityFee: null,
      maxFeePerGas: null,
      maxPriorityFeePerGas: null,
    },
    events: f.logs.map((l) => ({
      index: l.logIndex,
      address: l.address,
      topics: l.topics,
      data: l.data,
      dataBytes: 0,
    })),
    nonceUsed: null,
    checkedAt: 0,
    protocolEvents: parsed.protocolEvents,
    pools: {},
    allowances: [],
    nativeBalance: null,
    codes: {},
    batch: decodeBatch(f.chain, f.to, f.input),
    ...over,
  };
}

describe("F-034 protocol action names", () => {
  it("names a Uniswap v3 swap through SwapRouter02 from the factory-verified pool", () => {
    const f = uniswapV3 as unknown as Fixture;
    const tx = txFrom(f);
    const pool = tx.protocolEvents.find((e) => e.type === "pool-swap");
    expect(pool?.type).toBe("pool-swap");
    // Without a verified pool, the listed router names the app (Router 2 can use several Uniswap versions).
    const plain = interpret(tx, "ETH");
    expect(plain.kind).toBe("swap");
    expect(plain.named[0]).toMatchObject({ kind: "swap", protocol: "Uniswap", evidence: "contract" });
    // With the pool its factory lists (what the page reads live), the pool's exchange names it.
    const p = pool as Extract<typeof pool, { type: "pool-swap" }>;
    const verified = interpret(
      txFrom(f, {
        pools: {
          [p.pool.toLowerCase()]: {
            address: p.pool,
            version: "v3",
            token0: "0x0",
            token1: "0x0",
            fee: 3000,
            factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
            dex: "Uniswap v3",
            verified: true,
          } as never,
        },
      }),
      "ETH",
    );
    expect(verified.named[0]).toMatchObject({ kind: "swap", protocol: "Uniswap v3", evidence: "event" });
    const sides = [verified.named[0]!.amountOut!.symbol, verified.named[0]!.amountIn!.symbol];
    expect(sides).toContain("USDC");
  });

  it("names a Universal Router swap of ETH, backed by the real token movements", () => {
    const tx = txFrom(universalRouter as unknown as Fixture);
    const it = interpret(tx, "ETH");
    expect(it.kind).toBe("swap");
    expect(it.named[0]).toMatchObject({ kind: "swap", protocol: "Uniswap", category: "dex" });
    expect(it.named[0]!.amountOut).toMatchObject({
      token: "native",
      raw: (universalRouter as unknown as Fixture).value,
    });
  });

  it("names a 1inch swap after the aggregator, not the pools it used", () => {
    const it = interpret(txFrom(oneInch as unknown as Fixture), "ETH");
    expect(it.kind).toBe("swap");
    expect(it.named[0]).toMatchObject({
      kind: "swap",
      protocol: "1inch",
      category: "aggregator",
      evidence: "contract",
    });
  });

  it("reads an Aave v3 supply from the pool's own Supply event", () => {
    const tx = txFrom(aaveSupply as unknown as Fixture);
    const it = interpret(tx, "ETH");
    expect(it.named).toHaveLength(1);
    expect(it.named[0]).toMatchObject({ kind: "supply", protocol: "Aave v3", evidence: "event" });
    expect(it.named[0]!.amount!.symbol).toBe("WBTC");
    // The Supply event is explained now, not listed as unknown.
    const supplyLog = (aaveSupply as unknown as Fixture).logs.find((l) => l.topics[0]!.startsWith("0x2b627736"))!;
    expect(it.set.coverage.unexplained.map((e) => e.index)).not.toContain(supplyLog.logIndex);
  });

  it("an ETH deposit through Aave's gateway is shown as the coin supplied", () => {
    const it = interpret(txFrom(aaveEth as unknown as Fixture), "ETH");
    expect(it.named[0]).toMatchObject({ kind: "supply", protocol: "Aave v3" });
    expect(it.named[0]!.amount).toMatchObject({ token: "native", raw: "1800000000000000000" });
  });

  it("bridge destinations: Across names the network and recipient in its own deposit event", () => {
    const f = acrossDeposit as unknown as Fixture;
    const it = interpret(txFrom(f), "ETH");
    expect(it.named[0]).toMatchObject({
      kind: "bridge",
      protocol: "Across",
      evidence: "event",
      bridge: { chain: "arbitrum", chainId: 42161, recipient: f.from.toLowerCase(), source: "event" },
    });
  });

  it("bridge destinations: Base's own bridge goes only to Base, recipient from ERC20BridgeInitiated", () => {
    const f = baseBridge as unknown as Fixture;
    const it = interpret(txFrom(f), "ETH");
    expect(it.named[0]).toMatchObject({
      kind: "bridge",
      protocol: "Base bridge",
      evidence: "event",
      bridge: { chain: "base", chainId: null, source: "event" },
    });
    expect(it.named[0]!.amount!.symbol).toBe("rETH");
    expect(it.named[0]!.bridge!.recipient).toMatch(/^0x[0-9a-f]{40}$/);
  });

  it("bridge destinations: a deposit event from an unlisted contract or another sender is not used", () => {
    const f = acrossDeposit as unknown as Fixture;
    const moved = {
      ...f,
      logs: f.logs.map((l) => (l.topics[0]!.startsWith("0x32ed1a40") ? { ...l, address: "0x" + "11".repeat(20) } : l)),
    };
    const it = interpret(txFrom(moved), "ETH");
    expect(it.named[0]).toMatchObject({ kind: "bridge", protocol: "Across", evidence: "contract" });
    expect(it.named[0]!.bridge).toBeUndefined();
  });

  it("a Supply event from an unlisted contract is not used", () => {
    const f = aaveSupply as unknown as Fixture;
    const fake = { ...f, logs: f.logs.map((l) => ({ ...l, address: "0x1111111111111111111111111111111111111111" })) };
    const it = interpret(txFrom(fake), "ETH");
    expect(it.named.filter((n) => n.category === "lending")).toHaveLength(0);
  });

  it("reads a Seaport purchase: buyer, NFT and price from OrderFulfilled", () => {
    const it = interpret(txFrom(seaportBasic as unknown as Fixture), "ETH");
    expect(it.named[0]).toMatchObject({
      kind: "nft-buy",
      protocol: "OpenSea (Seaport)",
      evidence: "event",
      nftCount: 1,
    });
    expect(it.named[0]!.price).toMatchObject({ token: "native", raw: (seaportBasic as unknown as Fixture).value });
  });

  it("a sweep of several Seaport orders counts every NFT and adds up the prices", () => {
    const it = interpret(txFrom(seaportMany as unknown as Fixture), "ETH");
    expect(it.named[0]).toMatchObject({ kind: "nft-buy", nftCount: 3 });
    expect(BigInt(it.named[0]!.price!.raw)).toBeLessThanOrEqual(BigInt((seaportMany as unknown as Fixture).value));
  });

  it("accepting an offer on Seaport reads as a sale paid in WETH", () => {
    const it = interpret(txFrom(seaportOffer as unknown as Fixture), "ETH");
    expect(it.named[0]).toMatchObject({ kind: "nft-sell", protocol: "OpenSea (Seaport)" });
    expect(it.named[0]!.price!.symbol).toBe("WETH");
  });

  it("names nothing for a reverted transaction or an unlisted contract", () => {
    expect(interpret(txFrom(aaveSupply as Fixture, { status: "reverted" }), "ETH").named).toEqual([]);
    const f = oneInch as unknown as Fixture;
    const unlisted = interpret(txFrom({ ...f, to: "0x2222222222222222222222222222222222222222" }), "ETH");
    expect(unlisted.named).toEqual([]);
  });
});

describe("F-033 batch decoder", () => {
  it("lists a Multicall3 aggregate3Value batch with targets, values and decoded calls", () => {
    const batch = decodeBatch("ethereum", multicall3.to, multicall3.input)!;
    expect(batch.format).toBe("multicall3");
    expect(batch.total).toBe(batch.calls.length);
    expect(batch.calls.length).toBeGreaterThan(0);
    for (const c of batch.calls) {
      expect(c.target).toMatch(/^0x[0-9a-fA-F]{40}$/);
      expect(c.allowFailure).not.toBeNull();
      expect(c.call).not.toBeNull();
    }
  });

  it("unpacks a Safe MultiSend and flags the approval inside it", () => {
    const batch = decodeBatch("ethereum", safeMultiSend.to, safeMultiSend.input)!;
    expect(batch.format).toBe("safe-multisend");
    expect(batch.wallet?.toLowerCase()).toBe(safeMultiSend.to);
    expect(batch.calls.length).toBeGreaterThanOrEqual(2);
    const approve = batch.calls.find((c) => c.call?.status === "decoded" && c.call.key === "approve");
    expect(approve).toBeDefined();
    expect(approve!.risks.some((r) => r === "approval" || r === "unlimited-approval")).toBe(true);
    // Plain calls from MultiSendCallOnly are not delegate calls.
    expect(batch.calls.every((c) => !c.delegate && !c.risks.includes("delegatecall"))).toBe(true);
  });

  it("names Universal Router commands and reads their inputs", () => {
    const batch = decodeBatch("ethereum", universalRouter.to, universalRouter.input)!;
    expect(batch.format).toBe("universal-router");
    const names = batch.calls.map((c) => c.command?.name);
    expect(names).toContain("WRAP_ETH");
    expect(names.some((n) => n === "V2_SWAP_EXACT_IN" || n === "V3_SWAP_EXACT_IN" || n === "V4_SWAP")).toBe(true);
    const wrap = batch.calls.find((c) => c.command?.name === "WRAP_ETH")!;
    expect(wrap.inputs?.map((p) => p.name)).toEqual(["recipient", "amountMin"]);
  });

  it("an unknown router's commands stay unnamed", () => {
    const batch = decodeBatch("ethereum", "0x2222222222222222222222222222222222222222", universalRouter.input)!;
    expect(batch.calls.every((c) => c.command?.name === null)).toBe(true);
  });

  it("decodes multicall(uint256,bytes[]) on SwapRouter02 with the router as target", () => {
    const batch = decodeBatch("ethereum", uniswapV3.to, uniswapV3.input)!;
    expect(batch.format).toBe("multicall");
    expect(batch.calls.every((c) => c.target?.toLowerCase() === uniswapV3.to)).toBe(true);
  });

  it("flags an unlimited approve inside a Multicall3 batch", () => {
    const approve = `0x095ea7b3${"00".repeat(12)}${"ab".repeat(20)}${"f".repeat(64)}` as const;
    const data = encodeFunctionData({
      abi: [parseAbiItem("function aggregate3((address target, bool allowFailure, bytes callData)[] calls)")],
      args: [[{ target: "0xdAC17F958D2ee523a2206206994597C13D831ec7", allowFailure: false, callData: approve }]],
    });
    const batch = decodeBatch("ethereum", "0xcA11bde05977b3631167028862bE2a173976CA11", data)!;
    expect(batch.calls[0]!.risks).toContain("unlimited-approval");
  });

  it("flags a Universal Router Permit2 permit command", () => {
    const max = (1n << 160n) - 1n;
    const input = encodeAbiParameters(
      [
        {
          type: "tuple",
          components: [
            {
              type: "tuple",
              components: [
                { type: "address", name: "token" },
                { type: "uint160", name: "amount" },
                { type: "uint48", name: "expiration" },
                { type: "uint48", name: "nonce" },
              ],
              name: "details",
            },
            { type: "address", name: "spender" },
            { type: "uint256", name: "sigDeadline" },
          ],
        },
        { type: "bytes" },
      ],
      [
        {
          details: {
            token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
            amount: max,
            expiration: 1_800_000_000,
            nonce: 0,
          },
          spender: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af",
          sigDeadline: 1_800_000_000n,
        },
        "0x1234",
      ],
    );
    const data = encodeFunctionData({
      abi: [parseAbiItem("function execute(bytes commands, bytes[] inputs, uint256 deadline)")],
      args: ["0x0a", [input], 1_800_000_000n],
    });
    const batch = decodeBatch("ethereum", "0x66a9893cc07d91d95644aedd05d03f95e1dba8af", data)!;
    expect(batch.calls[0]!.command).toEqual({ code: 0x0a, name: "PERMIT2_PERMIT" });
    expect(batch.calls[0]!.risks).toEqual(["permit2", "unlimited-approval"]);
    expect(batch.calls[0]!.inputs?.find((p) => p.name === "spender")).toBeDefined();
  });

  it("returns null for ordinary calls and malformed data", () => {
    expect(decodeBatch("ethereum", aaveSupply.to, aaveSupply.input)).toBeNull();
    expect(decodeBatch("ethereum", multicall3.to, multicall3.input.slice(0, 200))).toBeNull();
    expect(decodeBatch("ethereum", null, multicall3.input)).toBeNull();
  });
});
