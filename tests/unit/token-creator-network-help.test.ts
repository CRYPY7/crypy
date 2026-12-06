/** The network helper under the Token Creator / Token Lock network cards: add-network details, funds, faucets. */
import { describe, expect, it, vi } from "vitest";
import { TOKEN_CREATOR_TESTNETS, testnetConfig } from "@/config/token-creator";
import { coinToRaw, fundsState, safeFaucetUrl } from "@/lib/token-creator/network-help";
import { addChainParams } from "@/wallets/evm/wallet-add";

describe("adding a test network to the wallet", () => {
  it("asks for BNB Chain Testnet with chain id 97, tBNB and its own explorer", () => {
    expect(addChainParams(testnetConfig("bsc-testnet")!)).toEqual({
      chainId: "0x61",
      chainName: "BNB Chain Testnet",
      nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
      rpcUrls: testnetConfig("bsc-testnet")!.publicRpcUrls,
      blockExplorerUrls: ["https://testnet.bscscan.com"],
    });
  });

  it("asks for Sepolia with chain id 11155111 and SepoliaETH (never plain ETH)", () => {
    const params = addChainParams(testnetConfig("sepolia")!);
    expect(params.chainId).toBe("0xaa36a7");
    expect(params.nativeCurrency).toEqual({ name: "SepoliaETH", symbol: "SepoliaETH", decimals: 18 });
    expect(params.blockExplorerUrls).toEqual(["https://sepolia.etherscan.io"]);
    expect(params.rpcUrls.length).toBeGreaterThan(0);
    for (const url of params.rpcUrls) expect(url.startsWith("https://")).toBe(true);
  });
});

describe("faucets", () => {
  it("lists at least one https faucet per test network, the network's own first for BNB Chain", () => {
    for (const t of TOKEN_CREATOR_TESTNETS) {
      expect(t.faucets.length).toBeGreaterThan(0);
      for (const f of t.faucets) expect(safeFaucetUrl(f.url)).toBe(f.url);
    }
    expect(new URL(testnetConfig("bsc-testnet")!.faucets[0]!.url).hostname).toBe("www.bnbchain.org");
  });

  it("refuses links that aren't plain https", () => {
    expect(safeFaucetUrl("http://faucet.example")).toBeNull();
    expect(safeFaucetUrl("javascript:alert(1)")).toBeNull();
    expect(safeFaucetUrl("https://user:pass@faucet.example/")).toBeNull();
    expect(safeFaucetUrl("not a url")).toBeNull();
  });
});

describe("enough test coins?", () => {
  it("turns a fee like 0.05 into its smallest unit", () => {
    expect(coinToRaw("0.05", 18)).toBe(50_000_000_000_000_000n);
    expect(coinToRaw("1", 18)).toBe(10n ** 18n);
    expect(coinToRaw("", 18)).toBeNull();
    expect(coinToRaw("1e3", 18)).toBeNull();
  });

  it("needs the fee plus room for the network fee", () => {
    const fee = coinToRaw("0.1", 18)!;
    expect(fundsState(fee, fee)).toBe("low");
    expect(fundsState(coinToRaw("0.11", 18)!, fee)).toBe("enough");
    expect(fundsState(0n, null)).toBe("low");
    expect(fundsState(1n, null)).toBe("unknown");
  });
});

describe("GET /api/v1/token-creator/balance", async () => {
  vi.doMock("@/server/token-creator/networks", () => ({
    tcChain: (key: string) =>
      key === "bsc-testnet"
        ? { key, testnet: true, nativeSymbol: "tBNB", nativeDecimals: 18 }
        : key === "bsc"
          ? { key, testnet: false, nativeSymbol: "BNB", nativeDecimals: 18 }
          : null,
    tcClient: () => ({ getBalance: async () => 1230000000000000000n }),
  }));
  const { GET } = await import("@/app/api/v1/token-creator/balance/route");
  const { NextRequest } = await import("next/server");
  const call = async (q: string) =>
    (await GET(new NextRequest(`http://localhost/api/v1/token-creator/balance?${q}`))).json();
  const wallet = "0x1111111111111111111111111111111111111111";

  it("reads the test-coin balance on a test network", async () => {
    expect(await call(`chain=bsc-testnet&wallet=${wallet}`)).toMatchObject({
      ok: true,
      data: { balance: "1230000000000000000", symbol: "tBNB", decimals: 18 },
    });
  });

  it("answers only for test networks and real addresses", async () => {
    expect(await call(`chain=bsc&wallet=${wallet}`)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await call("chain=bsc-testnet&wallet=me")).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
  });
});
