import { type AbiEvent, encodeAbiParameters, pad, toEventSelector, toFunctionSelector } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  logs: [] as { range: [number, number]; topics: unknown }[],
  logsAt: new Map<number, unknown[]>(),
  tooWideAbove: Infinity,
  head: 10_000,
}));

vi.mock("@/server/chains/evm/providers", () => ({
  logsClient: () => ({
    request: async ({ params }: { params: [{ fromBlock: string; toBlock: string; topics?: unknown }] }) => {
      const from = Number(params[0].fromBlock);
      const to = Number(params[0].toBlock);
      state.logs.push({ range: [from, to], topics: params[0].topics });
      if (to - from + 1 > state.tooWideAbove) throw new Error("query returned more than 10000 results");
      const out: unknown[] = [];
      for (const [block, logs] of state.logsAt) if (block >= from && block <= to) out.push(...logs);
      return out;
    },
  }),
  getEvmClient: () => ({
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ timestamp: 1_700_000_000n + blockNumber }),
  }),
}));

import { getChain } from "@/config/chains";
import { MAX_SELECTORS, bytecodeSelectors, guessKind, guessedFunction } from "@/lib/contracts/selectors";
import { contractEvents, decodeRow } from "@/server/contracts/events";
import { metricRows } from "@/server/contracts/metrics";
import { pickSignature } from "@/server/contracts/signatures";
import { readShareParams, shareUrl } from "@/modules/tools/contract-reader/api";

const eth = getChain("ethereum")!;
const TOKEN = "0x1111111111111111111111111111111111111111";
const OWNER = "0x2222222222222222222222222222222222222222";
const SPENDER = "0x3333333333333333333333333333333333333333";

const transfer = {
  type: "event",
  name: "Transfer",
  anonymous: false,
  inputs: [
    { name: "from", type: "address", indexed: true },
    { name: "to", type: "address", indexed: true },
    { name: "value", type: "uint256", indexed: false },
  ],
} as const;
const approval = { ...transfer, name: "Approval" } as const;

function log(block: number, logIndex: number, event: AbiEvent = transfer, value = 5n) {
  return {
    address: TOKEN,
    topics: [toEventSelector(event), pad(OWNER as `0x${string}`), pad(SPENDER as `0x${string}`)],
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
    blockNumber: `0x${block.toString(16)}`,
    logIndex: `0x${logIndex.toString(16)}`,
    transactionHash: `0x${block.toString(16).padStart(64, "0")}`,
  };
}

beforeEach(() => {
  state.logs = [];
  state.logsAt = new Map();
  state.tooWideAbove = Infinity;
});

describe("bytecode selectors (unverified contracts)", () => {
  it("finds PUSH4 <selector> EQ in the dispatcher and skips push data", () => {
    const sel = toFunctionSelector("function balanceOf(address)").slice(2);
    // DUP1 PUSH4 sel EQ PUSH2 0x0040 JUMPI, then a PUSH32 whose data contains a fake "63 aabbccdd 14".
    const code = `0x80` + `63${sel}14` + `610040` + `57` + `7f${"63aabbccdd14".padEnd(64, "0")}` + `63ffffffff14`;
    expect(bytecodeSelectors(code)).toEqual([`0x${sel}`]);
    expect(bytecodeSelectors("0xzz")).toEqual([]);
    const many = "0x" + Array.from({ length: 400 }, (_, i) => `63${(0x10000000 + i).toString(16)}14`).join("");
    expect(bytecodeSelectors(many)).toHaveLength(MAX_SELECTORS);
  });

  it("labels guesses: reads without inputs can be read, writes and unknown can't", () => {
    expect(guessKind("totalSupply()")).toBe("read");
    expect(guessKind("setFee(uint256)")).toBe("write");
    expect(guessKind("transferOwnership(address)")).toBe("write");
    expect(guessKind(null)).toBe("unknown");
    expect(guessedFunction("decimals()")?.outputs).toEqual([{ name: "", type: "uint8" }]);
    expect(guessedFunction("someOddRead()")?.outputs).toEqual([]);
    expect(guessedFunction("balanceOf(address)")).toBeNull();
  });

  it("picks a database name only when it really hashes to the selector", () => {
    const selector = toFunctionSelector("function transfer(address,uint256)");
    expect(
      pickSignature(selector, [
        { name: "fake(uint256)", hasVerifiedContract: true },
        { name: "transfer(address,uint256)", hasVerifiedContract: false },
      ]),
    ).toBe("transfer(address,uint256)");
    expect(pickSignature(selector, [{ name: "<script>()" }])).toBeNull();
    expect(pickSignature(selector, "junk")).toBeNull();
  });
});

describe("contract events", () => {
  const bySelector = new Map<string, AbiEvent>([
    [toEventSelector(transfer).toLowerCase(), transfer],
    [toEventSelector(approval).toLowerCase(), approval],
  ]);

  it("decodes a log with the ABI, and shows an unknown event by its topic", () => {
    const row = decodeRow(log(100, 2), bySelector as never);
    expect(row).toMatchObject({ name: "Transfer", block: 100, logIndex: 2 });
    expect(row?.fields.map((f) => f.name)).toEqual(["from", "to", "value"]);
    expect(row?.fields[2]?.value).toEqual({ kind: "number", value: "5" });
    const unknown = decodeRow({ ...log(100, 3), topics: ["0x" + "ab".repeat(32)] }, bySelector as never);
    expect(unknown).toMatchObject({ name: null, topic0: "0x" + "ab".repeat(32), fields: [] });
    expect(decodeRow({ ...log(1, 1), transactionHash: "nope" }, bySelector as never)).toBeNull();
  });

  it("searches newest first, stops at a page, gives a cursor, and adds block times", async () => {
    for (let b = 9_000; b <= 10_000; b += 10) state.logsAt.set(b, [log(b, 0)]);
    const page = await contractEvents(eth, TOKEN, {
      events: [transfer, approval] as never,
      topic0: null,
      involving: null,
      from: 5_001n,
      to: 10_000n,
      cursor: null,
    });
    expect(page.rows).toHaveLength(50);
    expect(page.rows[0]!.block).toBe(10_000);
    expect(page.rows[0]!.time).toBe(1_700_000_000 + 10_000);
    expect(page.cursor).toMatch(/^\d+:\d+$/);
    // The next page continues below the cursor without repeating rows.
    const [block, index] = page.cursor!.split(":").map(Number);
    const next = await contractEvents(eth, TOKEN, {
      events: [transfer] as never,
      topic0: null,
      involving: null,
      from: 5_001n,
      to: 10_000n,
      cursor: { block: BigInt(block!), logIndex: index! },
    });
    expect(next.rows[0]!.block).toBeLessThan(page.rows[49]!.block);
  });

  it("shrinks the block range when a node refuses a wide one", async () => {
    state.tooWideAbove = 32;
    state.logsAt.set(9_990, [log(9_990, 1)]);
    const page = await contractEvents(eth, TOKEN, {
      events: [transfer] as never,
      topic0: null,
      involving: null,
      from: 9_900n,
      to: 10_000n,
      cursor: null,
    });
    expect(page.rows.map((r) => r.block)).toEqual([9_990]);
    expect(state.logs.some((l) => l.range[1] - l.range[0] + 1 <= 32)).toBe(true);
  });

  it("filters by an address in any indexed position (one search per position)", async () => {
    state.logsAt.set(9_999, [log(9_999, 0, approval)]);
    await contractEvents(eth, TOKEN, {
      events: [approval] as never,
      topic0: toEventSelector(approval),
      involving: SPENDER,
      from: 9_990n,
      to: 10_000n,
      cursor: null,
    });
    const topics = state.logs.slice(0, 3).map((l) => l.topics as unknown[]);
    expect(topics.map((t) => t.length)).toEqual([2, 3, 4]);
    expect(topics[1]![2]).toBe(pad(SPENDER as `0x${string}`).toLowerCase());
  });
});

describe("contract reader metrics and share links", () => {
  it("groups daily counts per chain, newest day first", () => {
    expect(
      metricRows([
        { day: "2026-12-07", feature: "load:bsc", count: 3 },
        { day: "2026-12-08", feature: "read:ethereum", count: 2 },
        { day: "2026-12-08", feature: "load:ethereum", count: 5 },
        { day: "2026-12-08", feature: "test:ethereum", count: 4 },
        { day: "2026-12-08", feature: "junk", count: 9 },
      ]),
    ).toEqual([
      { day: "2026-12-08", chain: "ethereum", load: 5, read: 2, past: 0, events: 0, test: 4 },
      { day: "2026-12-07", chain: "bsc", load: 3, read: 0, past: 0, events: 0, test: 0 },
    ]);
  });

  it("puts chain, address, function and inputs in the link (never results), and reads them back", () => {
    const url = shareUrl("https://crypy.org/en/tools/contract-reader", "bsc", TOKEN, {
      signature: "balanceOf(address)",
      args: [OWNER],
    });
    expect(url).not.toContain("result");
    const back = readShareParams(new URL(url).search);
    expect(back).toEqual({ chain: "bsc", address: TOKEN, call: { signature: "balanceOf(address)", args: [OWNER] } });
    expect(readShareParams("?chain=bsc&address=0x12&fn=x()").address).toBeNull();
    expect(readShareParams(`?address=${TOKEN}&fn=<img>&args=[1]`).call).toBeNull();
    expect(readShareParams(`?address=${TOKEN}&fn=a()&args={"x":1}`).call).toEqual({ signature: "a()", args: [] });
  });
});
