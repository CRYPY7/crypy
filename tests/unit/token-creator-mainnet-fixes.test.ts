import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fixes after the BNB Chain launch (2026-12-08, owner's screenshots): a wallet without enough coins is told so before
 * any test runs, nodes that answer "OutOfFunds" are understood, a phone wallet that didn't approve a network gets a
 * clear answer instead of waiting, and the contract test count lives in one constant.
 */

const actions = vi.hoisted(() => ({
  readContract: vi.fn(),
  getBalance: vi.fn(),
  call: vi.fn(),
  estimateGas: vi.fn(),
  getGasPrice: vi.fn(),
  getConnection: vi.fn(),
  sendTransaction: vi.fn(),
  switchChain: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
vi.mock("wagmi/actions", () => actions);

const { failureReason, previewCreateToken, NO_FUNDS } = await import("@/wallets/evm/create-token-runner");
const { previewLock } = await import("@/wallets/evm/token-lock-runner");
const { sessionAllows } = await import("@/wallets/evm/wallet-add-runner");
const { addNetworkVia, withAnswerTimeout } = await import("@/wallets/evm/wallet-add");
const { CONTRACT_TESTS, TOKEN_CREATOR_TESTNETS } = await import("@/config/token-creator");

const CREATOR = "0x24d0000000000000000000000000000000000b20" as const;
const FEE = "100000000000000000"; // 0.1 BNB, the BNB Chain standard fee
const config = {} as never;

const order = {
  chainId: 56,
  creator: CREATOR,
  args: {
    kind: "standard" as const,
    params: {
      name: "Sunrise Coin",
      symbol: "SUN",
      decimals: 18,
      supply: 1_000_000n,
      mintCap: 0n,
      recipient: CREATOR,
      owner: "0x0000000000000000000000000000000000000000" as const,
      burnable: true,
    },
    config: null,
  },
  salt: `0x${"11".repeat(32)}`,
  fee: FEE,
  pass: null,
};

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
});

describe("not enough coins (screenshot #1)", () => {
  it("reads the wallet's balance first and never tests a transaction it can't pay for", async () => {
    actions.readContract.mockResolvedValue(BigInt(FEE));
    actions.getBalance.mockResolvedValue({ value: 3_000_000_000_000_000n }); // 0.003 BNB
    const preview = await previewCreateToken(config, order as never);
    expect(preview).toMatchObject({
      tested: false,
      reason: "insufficient-funds",
      balance: "3000000000000000",
      need: FEE,
    });
    expect(actions.call).not.toHaveBeenCalled();
    // Read from the selected network (our public nodes), for the creating wallet.
    expect(actions.getBalance).toHaveBeenCalledWith(config, { chainId: 56, address: CREATOR });
  });

  it("tests as before when the balance covers the fee, or can't be read", async () => {
    actions.readContract.mockResolvedValue(BigInt(FEE));
    actions.call.mockResolvedValue({ data: `0x${"0".repeat(24)}${"ab".repeat(20)}` });
    actions.estimateGas.mockResolvedValue(3_700_000n);
    actions.getGasPrice.mockResolvedValue(50_000_000n);
    actions.getBalance.mockResolvedValue({ value: 10n ** 18n });
    expect(await previewCreateToken(config, order as never)).toMatchObject({ tested: true, reason: null });
    actions.getBalance.mockRejectedValue(new Error("node down"));
    expect(await previewCreateToken(config, order as never)).toMatchObject({ tested: true, reason: null });
  });

  it("understands every node's wording of 'not enough coins'", () => {
    for (const message of [
      "insufficient funds for gas * price + value: address 0x… have 0 want 100000000000000000",
      "EVM error: OutOfFunds",
      "execution reverted: out of funds",
    ]) {
      expect(NO_FUNDS.test(message)).toBe(true);
      expect(failureReason(new Error("call failed", { cause: { message } }))).toBe("insufficient-funds");
    }
    expect(failureReason(new Error("execution reverted"))).toBeNull();
  });

  it("Token Lock checks the coins for its fee too, after the token balance", async () => {
    const lockOrder = {
      chainId: 56,
      creator: CREATOR,
      token: "0x55d398326f99059fF775485246999027B3197955",
      amount: "1000",
      owner: CREATOR,
      startTime: 4_102_444_800,
      endTime: 4_102_444_800,
      fee: "50000000000000000",
      pass: null,
    };
    actions.readContract.mockImplementation(async (_c: unknown, q: { functionName: string }) =>
      q.functionName === "fee" ? 50_000_000_000_000_000n : q.functionName === "allowance" ? 5_000n : 5_000n,
    );
    actions.getBalance.mockResolvedValue({ value: 0n });
    const preview = await previewLock(config, lockOrder as never);
    expect(preview).toMatchObject({ reason: "insufficient-funds", balance: "0", need: "50000000000000000" });
    expect(actions.call).not.toHaveBeenCalled();
  });

  it("the page names both amounts in every language", () => {
    for (const locale of ["en", "es", "pt-BR", "ru", "tr", "vi", "zh-CN"]) {
      const m = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
      for (const tool of ["token-creator", "token-lock"]) {
        const text = m.tools[tool].create.errors.lowBalance as string;
        for (const p of ["{need}", "{have}", "{symbol}"]) expect(text, `${locale} ${tool}`).toContain(p);
        expect(m.tools[tool].create.errors.passOff as string, `${locale} ${tool}`).toContain("{network}");
      }
    }
  });
});

describe("phone wallets and test networks (Trust Wallet over WalletConnect)", () => {
  it("knows when the wallet app didn't approve a network", () => {
    const session = (chains: string[]) => ({ session: { namespaces: { eip155: { chains } } } });
    expect(sessionAllows(session(["eip155:1", "eip155:56"]), 97)).toBe(false);
    expect(sessionAllows(session(["eip155:1", "eip155:56"]), 56)).toBe(true);
    expect(sessionAllows(session(["eip155:56", "eip155:97"]), 97)).toBe(true);
    // Browser wallets have no session: they are asked as usual.
    expect(sessionAllows({}, 97)).toBe(true);
    expect(sessionAllows(null, 97)).toBe(true);
  });

  it("a wallet that never answers ends as 'failed', not an endless spinner", async () => {
    const silent = () => new Promise<never>(() => {});
    const bscTestnet = TOKEN_CREATOR_TESTNETS.find((t) => t.key === "bsc-testnet")!;
    expect(await addNetworkVia(silent, bscTestnet, 20)).toEqual({ status: "failed" });
    await expect(withAnswerTimeout(Promise.resolve(7), 20)).resolves.toBe(7);
  });
});

describe("Tested and reviewed", () => {
  it("shows the current contract test count from one constant", () => {
    expect(CONTRACT_TESTS.tests).toBe(196);
    const trust = readFileSync("src/modules/tools/token-creator/trust.tsx", "utf8");
    expect(trust).toContain("CONTRACT_TESTS.tests");
    expect(trust).not.toMatch(/\b19[0-9] (contract )?tests\b/);
  });
});
