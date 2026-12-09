import { encodeAbiParameters } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const state = vi.hoisted(() => ({
  storage: {} as Record<string, string>,
  code: "0x6080",
  call: null as string | null,
  beaconImpl: null as string | null,
  fetches: [] as string[],
  sourcify: new Map<string, unknown>(),
  etherscan: new Map<string, unknown>(),
}));

vi.mock("@/server/chains/evm/providers", () => ({
  getEvmClient: () => ({
    getCode: async () => state.code,
    getStorageAt: async ({ slot }: { slot: string }) => state.storage[slot] ?? "0x" + "0".repeat(64),
    readContract: async () => {
      if (!state.beaconImpl) throw new Error("revert");
      return state.beaconImpl;
    },
    call: async () => {
      if (!state.call) throw new Error("revert");
      return { data: state.call };
    },
  }),
}));
vi.mock("@/server/saved/store", () => ({ readSavedOne: async () => undefined, saveResults: async () => {} }));
vi.mock("@/server/env", () => ({ serverEnv: { ETHERSCAN_API_KEY: "TESTKEY0123456789ABCDEF" } }));
vi.mock("@/server/http/limit", () => ({
  limitedFetch: async (url: string) => {
    state.fetches.push(url);
    const sourcify = /sourcify\.dev\/server\/v2\/contract\/\d+\/(0x[0-9a-fA-F]{40})/.exec(url);
    if (sourcify) {
      const body = state.sourcify.get(sourcify[1]!.toLowerCase());
      return body ? Response.json(body) : new Response("{}", { status: 404 });
    }
    const address = /address=(0x[0-9a-fA-F]{40})/.exec(url)![1]!.toLowerCase();
    return Response.json(state.etherscan.get(address) ?? { status: "1", message: "OK", result: [{ SourceCode: "" }] });
  },
}));

import { getChain } from "@/config/chains";
import { MAX_PASTED_ABI, cleanEvents, eventSignatureOf, outputFields, parsePastedAbi } from "@/lib/contracts/abi";
import { highlightLine, mainFirst, parseEtherscanSources } from "@/lib/contracts/sources";
import { contractAbi, readSourcifyAnswer, resetContractAbis } from "@/server/contracts/abi";
import { DAILY_CAP, readSourceAnswer, resetEtherscan, takeEtherscanSlot } from "@/server/contracts/etherscan";
import { SLOTS, cloneTarget, detectProxy, facetAddresses, slotAddress } from "@/server/contracts/proxy";

const bsc = getChain("bsc")!;
const A = "0x1111111111111111111111111111111111111111";
const IMPL = "0x2222222222222222222222222222222222222222";
const BEACON = "0x3333333333333333333333333333333333333333";
const FACET2 = "0x4444444444444444444444444444444444444444";
const word = (address: string) => "0x" + address.slice(2).padStart(64, "0");

const fn = (name: string, outputs = [{ name: "", type: "uint256" }]) => ({
  type: "function",
  name,
  stateMutability: "view",
  inputs: [],
  outputs,
});
const transferEvent = {
  type: "event",
  name: "Transfer",
  anonymous: false,
  inputs: [
    { name: "from", type: "address", indexed: true },
    { name: "to", type: "address", indexed: true },
    { name: "value", type: "uint256", indexed: false },
  ],
};

beforeEach(() => {
  state.storage = {};
  state.code = "0x6080";
  state.call = null;
  state.beaconImpl = null;
  state.fetches = [];
  state.sourcify.clear();
  state.etherscan.clear();
  resetContractAbis();
  resetEtherscan();
});

describe("ABI helpers", () => {
  it("names unnamed outputs after the function (one output) or type and position", () => {
    expect(outputFields(fn("owner", [{ name: "", type: "address" }]) as never, A)[0]!.name).toBe("owner");
    const pair = fn("getReserves", [
      { name: "", type: "uint112" },
      { name: "", type: "uint256[]" },
    ]);
    expect(outputFields(pair as never, [1n, [2n]]).map((f) => f.name)).toEqual(["uint112_0", "uint256_1"]);
    expect(outputFields(fn("x", [{ name: "total", type: "uint256" }]) as never, 1n)[0]!.name).toBe("total");
  });

  it("keeps well-formed events and drops impossible ones", () => {
    const tooMany = {
      ...transferEvent,
      name: "Bad",
      inputs: Array(4).fill({ name: "a", type: "address", indexed: true }),
    };
    const events = cleanEvents([transferEvent, tooMany, { type: "event", name: "1x", inputs: [] }, fn("a")]);
    expect(events).toHaveLength(1);
    expect(eventSignatureOf(events[0]!)).toBe("Transfer(address,address,uint256)");
    expect(events[0]!.inputs[0]).toMatchObject({ indexed: true });
  });

  it("parses a pasted ABI (array or artifact), and refuses junk and oversize text", () => {
    const pasted = parsePastedAbi(JSON.stringify([fn("totalSupply"), transferEvent]));
    expect(pasted.ok && pasted.abi.functions.length === 1 && pasted.abi.events?.length === 1).toBe(true);
    expect(parsePastedAbi(JSON.stringify({ abi: [fn("x")] })).ok).toBe(true);
    expect(parsePastedAbi("not json")).toEqual({ ok: false, reason: "json" });
    expect(parsePastedAbi("[]")).toEqual({ ok: false, reason: "empty" });
    expect(parsePastedAbi(" ".repeat(MAX_PASTED_ABI + 1))).toEqual({ ok: false, reason: "size" });
  });
});

describe("source files", () => {
  it("reads Etherscan's three SourceCode shapes", () => {
    expect(parseEtherscanSources("contract Token {}", "Token")).toEqual([
      { path: "Token.sol", content: "contract Token {}" },
    ]);
    const multi = JSON.stringify({
      "b/Lib.sol": { content: "library L {}" },
      "a/Token.sol": { content: "contract Token is X {}" },
    });
    expect(parseEtherscanSources(multi, "Token").map((f) => f.path)).toEqual(["a/Token.sol", "b/Lib.sol"]);
    const standard = `{${JSON.stringify({ language: "Solidity", sources: { "x/A.sol": { content: "x" }, "z/Main.sol": { content: "contract Main {}" } } })}}`;
    expect(parseEtherscanSources(standard, "Main").map((f) => f.path)).toEqual(["z/Main.sol", "x/A.sol"]);
  });

  it("puts the main contract's file first", () => {
    const files = [
      { path: "a.sol", content: "interface I {}" },
      { path: "b.sol", content: "contract Main {}" },
    ];
    expect(mainFirst(files, "Main")[0]!.path).toBe("b.sol");
  });

  it("highlights Solidity as text parts, carrying block comments over lines", () => {
    const first = highlightLine('uint256 x = 0x10; // "hi" <b>', false);
    expect(first.tokens.map((t) => t.kind)).toEqual(["type", "plain", "number", "plain", "comment"]);
    expect(first.tokens.map((t) => t.text).join("")).toBe('uint256 x = 0x10; // "hi" <b>');
    const open = highlightLine("function f() /* start", false);
    expect(open.inComment).toBe(true);
    const close = highlightLine("end */ return 1;", true);
    expect(close.tokens[0]).toEqual({ kind: "comment", text: "end */" });
    expect(close.inComment).toBe(false);
  });
});

describe("proxy detection", () => {
  it("reads helpers: clone code, slot words, facets()", () => {
    expect(cloneTarget(`0x363d3d373d3d3d363d73${IMPL.slice(2)}5af43d82803e903d91602b57fd5bf3`)).toBe(IMPL);
    expect(cloneTarget("0x6080")).toBeNull();
    expect(slotAddress(word(IMPL))).toBe(IMPL);
    expect(slotAddress("0x" + "0".repeat(64))).toBeNull();
    const data = encodeAbiParameters(
      [{ type: "tuple[]", components: [{ type: "address" }, { type: "bytes4[]" }] }],
      [
        [
          [IMPL, ["0x12345678"]],
          [FACET2, []],
          [IMPL, ["0xabcdef01"]],
        ],
      ],
    );
    expect(facetAddresses(data)).toEqual([IMPL]);
  });

  it("tells EIP-1967, beacon, ZeppelinOS, clone and diamond apart", async () => {
    state.storage[SLOTS.eip1967] = word(IMPL);
    expect(await detectProxy(bsc, A)).toEqual({ kind: "eip1967", implementations: [IMPL] });
    state.storage = { [SLOTS.beacon]: word(BEACON) };
    state.beaconImpl = IMPL;
    expect(await detectProxy(bsc, A)).toEqual({ kind: "beacon", implementations: [IMPL], beacon: BEACON });
    state.storage = { [SLOTS.zeppelinos]: word(IMPL) };
    expect((await detectProxy(bsc, A))?.kind).toBe("zeppelinos");
    state.storage = {};
    state.code = `0x363d3d373d3d3d363d73${IMPL.slice(2)}5af43d82803e903d91602b57fd5bf3`;
    expect(await detectProxy(bsc, A)).toEqual({ kind: "eip1167", implementations: [IMPL] });
    state.code = "0x6080";
    state.call = encodeAbiParameters(
      [{ type: "tuple[]", components: [{ type: "address" }, { type: "bytes4[]" }] }],
      [
        [
          [IMPL, ["0x12345678"]],
          [FACET2, ["0x9abcdef0"]],
        ],
      ],
    );
    expect(await detectProxy(bsc, A)).toEqual({ kind: "diamond", implementations: [IMPL, FACET2] });
    state.call = null;
    expect(await detectProxy(bsc, A)).toBeNull();
  });
});

describe("Etherscan fallback", () => {
  it("reads getsourcecode answers", () => {
    expect(readSourceAnswer({ status: "1", result: [{ SourceCode: "" }] })).toEqual({ status: "missing" });
    expect(readSourceAnswer({ status: "0", message: "NOTOK", result: "Missing or invalid API Key" })).toBe("refused");
    const verified = readSourceAnswer({
      status: "1",
      result: [
        {
          SourceCode: "contract T {}",
          ABI: JSON.stringify([fn("a")]),
          ContractName: "T",
          CompilerVersion: "v0.8.20+commit.a1b79de6",
          OptimizationUsed: "1",
          Runs: "200",
          Proxy: "1",
          Implementation: IMPL.toLowerCase(),
        },
      ],
    });
    expect(verified).toMatchObject({
      status: "verified",
      name: "T",
      optimizer: { enabled: true, runs: 200 },
      implementation: IMPL,
    });
  });

  it("paces calls: 4 a second", () => {
    const now = Date.UTC(2026, 11, 8, 12);
    expect([1, 2, 3, 4, 5].map(() => takeEtherscanSlot(now))).toEqual([true, true, true, true, false]);
    expect(takeEtherscanSlot(now + 1000)).toBe(true);
    expect(DAILY_CAP).toBeLessThanOrEqual(100_000);
  });

  it("uses Sourcify first and asks the explorer only when Sourcify lacks the contract", async () => {
    state.sourcify.set(A, {
      match: "exact_match",
      abi: [fn("a")],
      compilation: { name: "A", compilerVersion: "0.8.20" },
    });
    const found = await contractAbi(bsc, A);
    expect(found).toMatchObject({ status: "verified", exact: true, source: "sourcify" });
    expect(state.fetches.some((u) => u.includes("etherscan"))).toBe(false);
  });

  it("falls back to the explorer (a BscScan-only token) and says which source answered", async () => {
    state.etherscan.set(A, {
      status: "1",
      result: [{ SourceCode: "contract B {}", ABI: JSON.stringify([fn("b"), transferEvent]), ContractName: "B" }],
    });
    const found = await contractAbi(bsc, A);
    expect(found).toMatchObject({
      status: "verified",
      source: "etherscan",
      verification: { sourcify: "none", etherscan: "verified" },
    });
    if (found.status === "verified") expect(found.abi.events).toHaveLength(1);
    expect(state.fetches.find((u) => u.includes("etherscan"))).toContain("chainid=56");
    // Asked again: served from memory, no new call.
    const before = state.fetches.length;
    await contractAbi(bsc, A);
    expect(state.fetches.length).toBe(before);
  });

  it("merges a diamond's facets and a proxy's implementation", async () => {
    state.call = encodeAbiParameters(
      [{ type: "tuple[]", components: [{ type: "address" }, { type: "bytes4[]" }] }],
      [
        [
          [IMPL, ["0x12345678"]],
          [FACET2, ["0x9abcdef0"]],
        ],
      ],
    );
    state.sourcify.set(IMPL.toLowerCase(), { match: "match", abi: [fn("one")], compilation: { name: "FacetOne" } });
    state.sourcify.set(FACET2.toLowerCase(), { match: "match", abi: [fn("two")], compilation: { name: "FacetTwo" } });
    const found = await contractAbi(bsc, A);
    expect(found.status).toBe("verified");
    if (found.status !== "verified") return;
    expect(found.proxy).toMatchObject({ kind: "diamond", selfVerified: false });
    expect(found.proxy?.facets?.map((f) => f.name)).toEqual(["FacetOne", "FacetTwo"]);
    expect(found.abi.functions.map((f) => f.name).sort()).toEqual(["one", "two"]);
  });

  it("says not verified for an unknown contract on both sources", async () => {
    expect(await contractAbi(bsc, A)).toMatchObject({
      status: "not-verified",
      verification: { sourcify: "none", etherscan: "missing" },
    });
  });

  it("reads Sourcify's deployment block and creator", () => {
    const read = readSourcifyAnswer({
      match: "match",
      abi: [],
      deployment: { deployer: IMPL, blockNumber: "123", transactionHash: "0x" + "ab".repeat(32) },
    });
    expect(read.creation).toEqual({ creator: IMPL.toLowerCase(), tx: "0x" + "ab".repeat(32), block: 123 });
  });
});
