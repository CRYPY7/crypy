import { describe, expect, it, vi } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionZeroDataError, erc20Abi } from "viem";

/**
 * A new pool (no code yet) holds 0 of the wallet's LP tokens; that is not a network failure. Found on the BNB Chain
 * fork: every first deposit into a new pool ended with "The network couldn't be read just now".
 */
const actions = vi.hoisted(() => ({ readContract: vi.fn() }));
vi.mock("wagmi/actions", async (importOriginal) => ({ ...(await importOriginal<object>()), ...actions }));

const { lpBalanceOf } = await import("@/wallets/evm/add-liquidity-runner");

const order = {
  chainId: 56,
  dexId: "pancakeswap-v2",
  account: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  token: "0x26Bb85bb0Fc7Fa2Fe674D336a78a0e9eF50e3643",
  pair: "native",
  tokenAmount: "1",
  pairAmount: "1",
  tokenMin: "1",
  pairMin: "1",
  deadline: 0,
};

const zeroData = () =>
  new ContractFunctionExecutionError(new ContractFunctionZeroDataError({ functionName: "balanceOf" }), {
    abi: erc20Abi,
    functionName: "balanceOf",
    args: ["0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"],
    contractAddress: "0xB96059eB20fF644896b1dcc4c62e161Cc35B1c13",
  });

describe("LP balance before the first deposit", () => {
  it("is 0 when the pool has no code yet", async () => {
    actions.readContract.mockRejectedValueOnce(zeroData());
    expect(await lpBalanceOf({} as never, order)).toBe(0n);
  });

  it("still fails when the network doesn't answer", async () => {
    actions.readContract.mockRejectedValueOnce(new Error("fetch failed"));
    await expect(lpBalanceOf({} as never, order)).rejects.toThrow("fetch failed");
  });

  it("reads the balance of an existing pool", async () => {
    actions.readContract.mockResolvedValueOnce(42n);
    expect(await lpBalanceOf({} as never, order)).toBe(42n);
  });
});
