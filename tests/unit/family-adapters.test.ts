/**
 * Shared adapter tests (Tron step 1): the same checks run against every chain family's adapter, then the Tron
 * adapter's lookups with fixed answers.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountId, assetId, isChainId, parseAccountId } from "@/lib/chains/caip";
import { tronFromHex } from "@/lib/chains/tron-address";

vi.mock("server-only", () => ({}));

const wallet = vi.fn();
const client = { getCode: vi.fn(), readContract: vi.fn() };
vi.mock("@/server/chains/tron/providers", () => ({
  tronWallet: (...args: unknown[]) => wallet(...args),
  getTronClient: () => client,
}));

const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const USDT_HEX41 = "41a614f803b6fd780986a42c78ec9c7f77e6ded13c";
/** A made-up wallet (20 bytes of 0x11), written the Tron way. */
const HOLDER = tronFromHex("11".repeat(20));
const TX = "1b831cd9ae122bd3ec3d86d3f208510cd67504b129e725bd07a6918f1570b009";

/** One valid address, one transaction id and one other family's address per family. */
const samples = {
  evm: {
    address: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    tx: `0x${TX}`,
    foreign: USDT,
  },
  tron: { address: USDT, tx: TX, foreign: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
} as const;

async function families() {
  const { familyAdapters } = await import("@/server/chains/families");
  const { networks } = await import("@/config/networks");
  return familyAdapters.map((adapter) => ({
    adapter,
    chains: networks.filter((n) => n.family === adapter.family),
    sample: samples[adapter.family as keyof typeof samples],
  }));
}

describe("every family adapter", () => {
  it("has samples and at least one network", async () => {
    for (const { adapter, chains, sample } of await families()) {
      expect(sample, adapter.family).toBeDefined();
      expect(chains.length, adapter.family).toBeGreaterThan(0);
    }
  });

  it("reads its own addresses, keeps them stable, and leaves other families' alone", async () => {
    for (const { adapter, sample } of await families()) {
      const parsed = adapter.parseAddress(sample.address)!;
      expect(parsed.checksumValid, adapter.family).not.toBe(false);
      expect(adapter.parseAddress(parsed.normalized)!.normalized, adapter.family).toBe(parsed.normalized);
      expect(adapter.parseAddress(sample.foreign), adapter.family).toBeNull();
      expect(adapter.parseAddress("hello"), adapter.family).toBeNull();
      expect(adapter.parseAddress(""), adapter.family).toBeNull();
    }
  });

  it("reads transaction ids and refuses other text", async () => {
    for (const { adapter, sample } of await families()) {
      expect(adapter.parseTxId(sample.tx), adapter.family).not.toBeNull();
      expect(adapter.parseTxId(sample.address), adapter.family).toBeNull();
      expect(adapter.parseTxId("0x123"), adapter.family).toBeNull();
    }
  });

  it("gives valid CAIP ids and https explorer links on its networks", async () => {
    for (const { adapter, chains, sample } of await families()) {
      for (const chain of chains) {
        expect(isChainId(chain.caip2), chain.key).toBe(true);
        const address = adapter.parseAddress(sample.address)!.normalized;
        expect(parseAccountId(accountId(chain.caip2, address))?.address, chain.key).toBe(address);
        expect(assetId(chain.caip2, "token", address), chain.key).toContain(chain.caip2);
        for (const kind of ["address", "tx", "token"] as const) {
          const url = new URL(adapter.explorerUrl(chain, kind, kind === "tx" ? sample.tx : address));
          expect(url.protocol, chain.key).toBe("https:");
          expect(url.href, chain.key).toContain(kind === "tx" ? sample.tx : address);
        }
      }
    }
  });
});

describe("Tron adapter lookups (fixed answers)", () => {
  beforeEach(() => {
    wallet.mockReset();
    client.getCode.mockReset();
    client.readContract.mockReset();
  });

  const lookups = async () => {
    const { tronAdapter } = await import("@/server/chains/tron/adapter");
    const { tron } = await import("@/config/tron");
    return { tronAdapter, tron };
  };

  it("an address Tron hasn't activated: an unused account with 0 TRX", async () => {
    const { tronAdapter, tron } = await lookups();
    wallet.mockResolvedValue({});
    client.getCode.mockResolvedValue("0x");
    const found = await tronAdapter.lookupAddress(tron, HOLDER);
    expect(found).toEqual({
      chain: "tron",
      kind: "account",
      hasActivity: false,
      nativeBalance: { raw: "0", decimals: 6 },
    });
    expect(wallet).toHaveBeenCalledWith(tron, "/wallet/getaccount", { address: HOLDER, visible: true });
  });

  it("an activated account with TRX", async () => {
    const { tronAdapter, tron } = await lookups();
    wallet.mockResolvedValue({ balance: 12_500_000, create_time: 1_600_000_000_000 });
    client.getCode.mockResolvedValue("0x");
    const found = await tronAdapter.lookupAddress(tron, HOLDER);
    expect(found.hasActivity).toBe(true);
    expect(found.nativeBalance).toEqual({ raw: "12500000", decimals: 6 });
  });

  it("a TRC-20 contract is a token, with its text cleaned", async () => {
    const { tronAdapter, tron } = await lookups();
    wallet.mockResolvedValue({ type: "Contract" });
    client.getCode.mockResolvedValue("0x6080");
    const answers: Record<string, unknown> = {
      name: "Tether‮ USD",
      symbol: "USDT",
      decimals: 6,
      totalSupply: 10n ** 15n,
    };
    client.readContract.mockImplementation(async ({ functionName }: { functionName: string }) => answers[functionName]);
    const found = await tronAdapter.lookupAddress(tron, USDT);
    expect(found.kind).toBe("token");
    expect(found.token).toEqual({
      name: "Tether USD",
      symbol: "USDT",
      decimals: 6,
      totalSupply: { raw: "1000000000000000", decimals: 6 },
    });
    // Contract calls use the 20-byte hex form.
    expect(client.readContract.mock.calls[0]![0].address).toBe(`0x${USDT_HEX41.slice(2)}`);
  });

  it("refuses an address with a bad checksum before asking anyone", async () => {
    const { tronAdapter, tron } = await lookups();
    await expect(tronAdapter.lookupAddress(tron, USDT.slice(0, -1) + "u")).rejects.toThrow();
    expect(wallet).not.toHaveBeenCalled();
  });

  it("a transaction: confirmed, reverted, pending and unknown", async () => {
    const { tronAdapter, tron } = await lookups();
    const tx = (ret?: string) => ({
      txID: TX,
      ret: ret ? [{ contractRet: ret }] : [{}],
      raw_data: {
        contract: [
          {
            type: "TriggerSmartContract",
            parameter: {
              value: { owner_address: "41" + "1".repeat(40), contract_address: USDT_HEX41, data: "a9059cbb" },
            },
          },
        ],
      },
    });
    const answer = (body: unknown, info: unknown) =>
      wallet.mockImplementation(async (_: unknown, path: string) =>
        path === "/wallet/gettransactionbyid" ? body : info,
      );

    answer(tx("SUCCESS"), { blockNumber: 88_000_000 });
    expect(await tronAdapter.lookupTransaction(tron, `0x${TX.toUpperCase()}`)).toMatchObject({
      chain: "tron",
      hash: TX,
      status: "success",
      blockNumber: "88000000",
      to: USDT,
    });
    answer(tx("OUT_OF_ENERGY"), { blockNumber: 88_000_000 });
    expect((await tronAdapter.lookupTransaction(tron, TX))!.status).toBe("reverted");
    answer(tx(), {});
    expect(await tronAdapter.lookupTransaction(tron, TX)).toMatchObject({ status: "pending", blockNumber: null });
    answer({}, {});
    expect(await tronAdapter.lookupTransaction(tron, TX)).toBeNull();
  });

  it("an answer for a different transaction is ignored", async () => {
    const { tronAdapter, tron } = await lookups();
    wallet.mockImplementation(async (_: unknown, path: string) =>
      path === "/wallet/gettransactionbyid"
        ? { txID: "f".repeat(64), raw_data: { contract: [{ type: "TransferContract", parameter: { value: {} } }] } }
        : {},
    );
    expect(await tronAdapter.lookupTransaction(tron, TX)).toBeNull();
  });
});

describe("search across families (Tron live)", () => {
  it("Tron is offered in search and asked only about its own transaction-id form", async () => {
    const { familyAdapters, familyChains } = await import("@/server/chains/families");
    const tron = familyAdapters.find((a) => a.family === "tron")!;
    expect(familyChains(tron).map((c) => c.key)).toEqual(["tron"]);
    expect(tron.parseTxId(TX)).toBe(TX);
    expect(tron.parseTxId(`0x${TX}`)).toBeNull();
    const evm = familyAdapters.find((a) => a.family === "evm")!;
    expect(familyChains(evm).some((c) => c.key === ("tron" as string))).toBe(false);
  });
});
