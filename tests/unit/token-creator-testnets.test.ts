import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeFunctionData, getAddress } from "viem";
import { chains, getChain, getChainByEvmId } from "@/config/chains";
import { TOKEN_CREATOR_TESTNETS, configuredFactories, factoryFor, lockFor, tcKeyByEvmId } from "@/config/token-creator";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { mainPool } from "@/lib/token-creator/onchain";
import { buildCreateLock } from "@/wallets/evm/token-lock";

const ME = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x2222222222222222222222222222222222222222";
const LOCK = "0x86609dE460cF494Edc5728d14141E89F4Ddb29c9";

/** networks.ts reads the server setting when env.ts loads: import a fresh copy per setting. */
async function networksWith(setting: string | undefined) {
  vi.resetModules();
  if (setting === undefined) delete process.env.TOKEN_CREATOR_TESTNETS;
  else process.env.TOKEN_CREATOR_TESTNETS = setting;
  return import("@/server/token-creator/networks");
}

afterEach(() => {
  delete process.env.TOKEN_CREATOR_TESTNETS;
});

describe("Token Creator test networks", () => {
  it("never join the site-wide chain list", () => {
    for (const testnet of TOKEN_CREATOR_TESTNETS) {
      expect(getChain(testnet.key)).toBeUndefined();
      expect(getChainByEvmId(testnet.evmChainId)).toBeUndefined();
      expect(chains.some((c) => c.evmChainId === testnet.evmChainId)).toBe(false);
    }
  });

  it("are off by default: the server offers and reads only mainnets", async () => {
    const off = await networksWith(undefined);
    expect(off.testnetsOn()).toBe(false);
    expect(off.tcChainKeys()).toEqual(["bsc", "ethereum"]);
    expect(off.tcChain("bsc-testnet")).toBeNull();
    expect(off.tcChain("sepolia")).toBeNull();
    expect(off.tcChain("bsc")?.testnet).toBe(false);
    // Other site chains aren't Token Creator networks.
    expect(off.tcChain("base")).toBeNull();
    const worker = await import("@/server/token-creator/worker");
    // BNB Chain mainnet is deployed (2026-12-08): with the test networks off, the worker still reads BNB Chain.
    expect(worker.tokenCreatorConfigured()).toBe(true);
  });

  it("appear after the mainnets when TOKEN_CREATOR_TESTNETS=on", async () => {
    const on = await networksWith("on");
    expect(on.tcChainKeys()).toEqual(["bsc", "ethereum", "bsc-testnet", "sepolia"]);
    const bscTestnet = on.tcChain("bsc-testnet")!;
    expect(bscTestnet).toMatchObject({ evmChainId: 97, nativeSymbol: "tBNB", testnet: true, config: null });
    expect(on.tcExplorerLink(bscTestnet, "token", TOKEN)).toBe(`https://testnet.bscscan.com/token/${TOKEN}`);
    expect(on.tcChain("sepolia")).toMatchObject({ evmChainId: 11155111, testnet: true });
    expect(on.tcChainName((key) => key, "sepolia")).toBe("tools.token-creator.testnets.sepolia");
    expect(on.tcChainName((key) => key, "bsc")).toBe("chains.bsc");
    const worker = await import("@/server/token-creator/worker");
    expect(worker.tokenCreatorConfigured()).toBe(true);
  });

  it("refuse any other value of the setting", async () => {
    await expect(networksWith("yes")).rejects.toThrow(/TOKEN_CREATOR_TESTNETS/);
  });

  it("have the owner's deployed contracts", () => {
    for (const key of ["bsc-testnet", "sepolia"]) {
      expect(factoryFor(key, "standard")).toBe("0x641fAE188fAA69F0Ab396F75ed15ee65A551C78F");
      expect(factoryFor(key, "tax")).toBe("0x87675B087b30171042A7259D766578b0f6674241");
      expect(lockFor(key)).toBe(LOCK);
    }
    expect(configuredFactories().find((f) => f.chain === "bsc-testnet")?.fromBlock).toBe(146766275);
    expect(configuredFactories().find((f) => f.chain === "sepolia")?.fromBlock).toBe(12278011);
    // BNB Chain mainnet (deployed 2026-12-08); Ethereum stays empty until the owner deploys there.
    expect(factoryFor("bsc", "standard")).toBe("0x572E609937E70731c06cc4ede4156F8070E9D319");
    expect(factoryFor("bsc", "tax")).toBe("0xFFc8f5E02A4C274833aB2834E4156aDafbC45e70");
    expect(lockFor("bsc")).toBe("0x670d2DbA8232A461726D28dF2d392CEb619ebBfB");
    expect(configuredFactories().find((f) => f.chain === "bsc")?.fromBlock).toBe(138201342);
    expect(factoryFor("ethereum", "standard")).toBeNull();
    expect(lockFor("ethereum")).toBeNull();
  });

  it("let the browser build transactions only to the configured test contracts", () => {
    expect(tcKeyByEvmId(97)).toBe("bsc-testnet");
    expect(tcKeyByEvmId(11155111)).toBe("sepolia");
    expect(tcKeyByEvmId(56)).toBe("bsc");
    const tx = buildCreateLock({
      chainId: 97,
      creator: ME,
      token: TOKEN,
      amount: "1000",
      owner: ME,
      startTime: 1_900_000_000,
      endTime: 1_900_000_000,
      fee: "50000000000000000",
      pass: null,
    });
    expect(tx.to).toBe(getAddress(LOCK));
    expect(decodeFunctionData({ abi: lockAbi, data: tx.data }).functionName).toBe("createLock");
  });

  it("know each test DEX's pool address", () => {
    expect(mainPool("bsc-testnet", TOKEN)).toMatchObject({ exchange: "PancakeSwap v2", pairedWith: "WBNB" });
    expect(mainPool("sepolia", TOKEN)).toMatchObject({ exchange: "Uniswap v2", pairedWith: "WETH" });
  });
});
