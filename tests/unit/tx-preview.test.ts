import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import type { TxApproval, TxTransfer } from "@/lib/chains/types";
import {
  NATIVE_LOG_ADDRESS,
  findingsFor,
  netChanges,
  revertReason,
  senderApprovals,
  verdictOf,
} from "@/lib/tx-preview/interpret";
import { parsePreviewInput, senderOfRaw } from "@/lib/tx-preview/request";

const ME = "0x1111111111111111111111111111111111111111";
const DEX = "0x2222222222222222222222222222222222222222";
const EVIL = "0x3333333333333333333333333333333333333333";
const TOKEN = "0x4444444444444444444444444444444444444444";
const NFT = "0x5555555555555555555555555555555555555555";

const transfer = (p: Partial<TxTransfer>): TxTransfer => ({
  standard: "erc20",
  token: TOKEN,
  from: ME,
  to: DEX,
  amount: "100",
  logIndex: 0,
  ...p,
});

describe("parsePreviewInput", () => {
  it("reads a wallet request object", () => {
    const r = parsePreviewInput(JSON.stringify({ from: ME, to: DEX, value: "0x10", data: "0xABCD", chainId: "0x38" }));
    expect(r).toEqual({
      ok: true,
      request: {
        from: "0x1111111111111111111111111111111111111111",
        to: "0x2222222222222222222222222222222222222222",
        value: "16",
        data: "0xabcd",
        chainId: 56,
        gas: null,
        delegation: false,
        raw: false,
      },
    });
  });

  it("reads eth_sendTransaction params and a whole JSON-RPC call", () => {
    const params = [{ from: ME, to: DEX, input: "0x", value: 5, gas: "0x5208" }];
    for (const text of [JSON.stringify(params), JSON.stringify({ method: "eth_sendTransaction", params })]) {
      const r = parsePreviewInput(text);
      expect(r.ok && r.request).toMatchObject({ value: "5", data: "0x", gas: "21000" });
    }
  });

  it("notes an EIP-7702 authorization list", () => {
    const r = parsePreviewInput(JSON.stringify({ from: ME, to: ME, authorizationList: [{ address: EVIL }] }));
    expect(r.ok && r.request.delegation).toBe(true);
  });

  it("refuses what it can't use", () => {
    expect(parsePreviewInput("  ")).toEqual({ ok: false, error: "empty" });
    expect(parsePreviewInput("hello")).toEqual({ ok: false, error: "format" });
    expect(parsePreviewInput(`0x${"a".repeat(64)}`)).toEqual({ ok: false, error: "format" });
    expect(parsePreviewInput(JSON.stringify({ from: ME }))).toEqual({ ok: false, error: "no-to" });
    expect(parsePreviewInput(JSON.stringify({ to: "0x12" }))).toEqual({ ok: false, error: "bad-address" });
    expect(parsePreviewInput(JSON.stringify({ to: DEX, value: "-1" }))).toEqual({ ok: false, error: "bad-value" });
    expect(parsePreviewInput(JSON.stringify({ to: DEX, data: "0xabc" }))).toEqual({ ok: false, error: "bad-data" });
    expect(parsePreviewInput("x".repeat(200_001))).toEqual({ ok: false, error: "too-large" });
  });

  it("reads a signed raw transaction and recovers its sender", async () => {
    // A throwaway test key (well-known Hardhat account #0): never a real wallet.
    const account = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
    const raw = await account.signTransaction({
      chainId: 1,
      type: "eip1559",
      to: DEX,
      value: 7n,
      data: "0x1234",
      nonce: 0,
      gas: 50_000n,
      maxFeePerGas: 1n,
      maxPriorityFeePerGas: 1n,
    });
    const r = parsePreviewInput(raw);
    expect(r.ok && r.request).toMatchObject({ to: DEX, value: "7", data: "0x1234", chainId: 1, raw: true });
    expect(await senderOfRaw(raw)).toBe(account.address);
    expect(parsePreviewInput("0x02f8")).toEqual({ ok: false, error: "format" });
  });
});

describe("netChanges", () => {
  it("nets movements per asset and keeps the native coin first", () => {
    const changes = netChanges(
      [
        transfer({ amount: "100" }),
        transfer({ from: DEX, to: ME, amount: "30" }),
        transfer({ token: NATIVE_LOG_ADDRESS, from: DEX, to: ME, amount: "5" }),
        transfer({ token: NATIVE_LOG_ADDRESS, from: ME, to: DEX, amount: "9" }),
        transfer({ token: EVIL, from: DEX, to: EVIL, amount: "1" }),
      ],
      ME,
    );
    expect(changes).toEqual([
      { token: "native", standard: "native", tokenId: null, direction: "out", amount: "4", counterparties: [DEX] },
      { token: TOKEN, standard: "erc20", tokenId: null, direction: "out", amount: "70", counterparties: [DEX] },
    ]);
  });

  it("keeps NFTs per token id and drops movements that cancel out", () => {
    const changes = netChanges(
      [
        transfer({ standard: "erc721", token: NFT, amount: "1", tokenId: "7" }),
        transfer({ standard: "erc721", token: NFT, from: DEX, to: ME, amount: "1", tokenId: "8" }),
        transfer({ amount: "5" }),
        transfer({ from: DEX, to: ME, amount: "5" }),
      ],
      ME.toUpperCase().replace("0X", "0x"),
    );
    expect(changes.map((c) => [c.tokenId, c.direction])).toEqual([
      ["7", "out"],
      ["8", "in"],
    ]);
  });

  it("treats wrapping as the wrapped token arriving", () => {
    const changes = netChanges([transfer({ standard: "wrap", from: TOKEN, to: ME, amount: "3" })], ME);
    expect(changes[0]).toMatchObject({ standard: "erc20", direction: "in", amount: "3" });
  });
});

describe("findings and verdict", () => {
  const base = {
    status: "success" as const,
    data: "0x",
    toKind: "contract" as const,
    toVerified: true,
    toKnown: false,
    delegation: false,
    changes: [],
    approvals: [],
    walletSpenders: new Set<string>(),
    flagged: [],
  };
  const approval = (p: Partial<TxApproval>): TxApproval => ({
    kind: "amount",
    token: TOKEN,
    owner: ME,
    spender: EVIL,
    amount: "1",
    unlimited: false,
    revoke: false,
    logIndex: 0,
    ...p,
  });

  it("keeps only the sender's own approvals", () => {
    expect(senderApprovals([approval({}), approval({ owner: DEX })], ME)).toHaveLength(1);
  });

  it("calls unlimited and approve-all permissions to a wallet dangerous", () => {
    const approvals = senderApprovals([approval({ unlimited: true }), approval({ kind: "all", token: NFT })], ME);
    const findings = findingsFor({ ...base, data: "0x095ea7b3", approvals, walletSpenders: new Set([EVIL]) });
    expect(findings.map((f) => f.key)).toEqual(["unlimited", "approveAll", "spenderWallet"]);
    expect(verdictOf(findings)).toBe("danger");
  });

  it("warns when a contract call only takes assets", () => {
    const out = netChanges([transfer({ token: NATIVE_LOG_ADDRESS })], ME);
    const findings = findingsFor({ ...base, data: "0x5f5e1000", changes: out });
    expect(findings.map((f) => f.key)).toEqual(["onlyOut"]);
    expect(verdictOf(findings)).toBe("warning");
  });

  it("doesn't warn on plain sends and swaps, and never says safe", () => {
    const send = findingsFor({ ...base, toKind: "wallet", changes: netChanges([transfer({})], ME) });
    expect(send.map((f) => f.key)).toEqual(["plainSend"]);
    const tokenSend = findingsFor({ ...base, data: "0xa9059cbb00", changes: netChanges([transfer({})], ME) });
    expect(tokenSend.map((f) => f.key)).toEqual(["tokenSend"]);
    const swap = findingsFor({
      ...base,
      data: "0x12345678",
      changes: netChanges([transfer({}), transfer({ token: EVIL, from: DEX, to: ME })], ME),
    });
    expect(verdictOf(swap)).toBe("noSigns");
  });

  it("flags lists, reverts, unverified contracts, delegations and calls to wallets", () => {
    const keys = findingsFor({
      ...base,
      status: "reverted",
      data: "0x12345678",
      toVerified: false,
      delegation: true,
      flagged: [EVIL],
    }).map((f) => f.key);
    expect(keys).toEqual(["delegation", "flagged", "reverted", "unverified"]);
    expect(findingsFor({ ...base, data: "0x12", toKind: "wallet" }).map((f) => f.key)).toEqual(["noChanges", "noCode"]);
    expect(findingsFor({ ...base, toVerified: false, toKnown: true }).map((f) => f.key)).toEqual(["noChanges"]);
  });
});

describe("revertReason", () => {
  it("cleans the node's message", () => {
    expect(revertReason("execution reverted: ERC20: transfer amount exceeds balance")).toBe(
      "ERC20: transfer amount exceeds balance",
    );
    expect(revertReason("execution reverted")).toBeNull();
    expect(revertReason("bad‮reason")).toBe("badreason");
    expect(revertReason(42)).toBeNull();
  });
});
