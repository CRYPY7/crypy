import { type AbiFunction, encodeErrorResult } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const OWNER = "0x1111111111111111111111111111111111111111";
const WALLET = "0x2222222222222222222222222222222222222222";
const TOKEN = "0x3333333333333333333333333333333333333333";
const MINTER = `0x${"9f".repeat(32)}`;

const state = vi.hoisted(() => ({
  hasMinter: false,
  source: "",
  callReverts: new Set<string>(),
}));

const ownableError = [
  { type: "error", name: "OwnableUnauthorizedAccount", inputs: [{ name: "account", type: "address" }] },
] as const;

vi.mock("@/server/chains/evm/providers", () => ({
  getEvmClient: () => ({
    readContract: async ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
      if (functionName === "owner") return OWNER;
      if (functionName === "MINTER_ROLE") return MINTER;
      if (functionName === "hasRole") return args?.[0] === MINTER && state.hasMinter;
      throw new Error("unknown");
    },
    call: async ({ data }: { data: string }) => {
      if (state.callReverts.has(data.slice(0, 10))) {
        throw Object.assign(new Error("execution reverted"), {
          cause: {
            data: encodeErrorResult({ abi: ownableError, errorName: "OwnableUnauthorizedAccount", args: [WALLET] }),
          },
        });
      }
      return { data: "0x" };
    },
  }),
}));
vi.mock("@/server/contracts/abi", () => ({
  contractSources: async () => ({
    via: "sourcify",
    name: "T",
    compiler: null,
    files: [{ path: "T.sol", content: state.source }],
  }),
}));
vi.mock("@/server/contracts/created", () => ({ contractCreated: async () => null }));
vi.mock("@/server/saved/store", () => ({ readSavedOne: async () => undefined }));
vi.mock("@/server/security/lists", () => ({ addressFlags: async () => ({ flagged: {}, listAt: 1 }) }));
vi.mock("@/server/tx-preview/service", () => ({ previewTransaction: async () => null }));

import { getChain } from "@/config/chains";
import { selectorOf } from "@/lib/contracts/abi";
import { writeAccess } from "@/server/contracts/write";

const view = (name: string, out: string, inputs: { name: string; type: string }[] = []): AbiFunction => ({
  type: "function",
  name,
  stateMutability: "view",
  inputs,
  outputs: [{ name: "", type: out }],
});
const write = (name: string, inputs: { name: string; type: string }[] = []): AbiFunction => ({
  type: "function",
  name,
  stateMutability: "nonpayable",
  inputs,
  outputs: [],
});

const functions = [
  view("owner", "address"),
  view("MINTER_ROLE", "bytes32"),
  view("hasRole", "bool", [
    { name: "role", type: "bytes32" },
    { name: "account", type: "address" },
  ]),
  write("setFee", [{ name: "fee", type: "uint256" }]),
  write("mint", [{ name: "amount", type: "uint256" }]),
  write("transfer", [
    { name: "to", type: "address" },
    { name: "amount", type: "uint256" },
  ]),
  write("openTrading"),
];

const SOURCE = `
contract T is Ownable, AccessControl {
  bytes32 public constant MINTER_ROLE = keccak256("MINTER");
  function setFee(uint256 fee) external onlyOwner { _fee = fee; }
  function mint(uint256 amount) external onlyRole(MINTER_ROLE) { _mint(msg.sender, amount); }
  function transfer(address to, uint256 amount) public returns (bool) { _transfer(msg.sender, to, amount); return true; }
}`;

beforeEach(() => {
  state.hasMinter = false;
  state.source = SOURCE;
  state.callReverts = new Set([selectorOf(write("openTrading"))]);
});

describe("who may call each write function", () => {
  const bsc = getChain("bsc")!;

  it("gates owner-only and role functions for a wallet that is neither, from the source and a test call", async () => {
    const access = await writeAccess(bsc, TOKEN, WALLET, functions, [...ownableError] as never, { sourceFrom: TOKEN });
    expect(access).toMatchObject({ owner: OWNER, isOwner: false });
    expect(access.gates).toEqual({
      "setFee(uint256)": "owner-only",
      "mint(uint256)": "role-missing",
      "transfer(address,uint256)": "open",
      // Not in the source text: tested with a read-only call from the wallet, which the contract refused as not owner.
      "openTrading()": "owner-only",
    });
  });

  it("opens owner functions to the owner and role functions to a role holder", async () => {
    state.hasMinter = true;
    state.callReverts.clear();
    const access = await writeAccess(bsc, TOKEN, OWNER, functions, [], { sourceFrom: TOKEN });
    expect(access.isOwner).toBe(true);
    expect(access.gates["setFee(uint256)"]).toBe("open");
    expect(access.gates["mint(uint256)"]).toBe("open");
    expect(access.gates["openTrading()"]).toBe("open");
  });

  it("without source (a pasted ABI), leaves functions with inputs to the test", async () => {
    const access = await writeAccess(bsc, TOKEN, WALLET, functions, [], { sourceFrom: null });
    expect(access.gates["setFee(uint256)"]).toBe("unknown");
    expect(access.gates["openTrading()"]).toBe("owner-only");
  });
});
