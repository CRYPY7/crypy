import { describe, expect, it, vi } from "vitest";
import {
  type DiscoverChunk,
  addChunk,
  assetFor,
  emptyDiscovery,
  gasNeeds,
  gasState,
  holdsTokens,
  inScan,
  ranked,
  sampleWallets,
  toPrice,
  withPrices,
} from "@/modules/tools/batch-balance/extras";
import type { ScanRow } from "@/modules/tools/batch-balance/results";

vi.mock("server-only", () => ({}));

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const T = "0x3333333333333333333333333333333333333333";
const U = "0x4444444444444444444444444444444444444444";

const row = (p: Partial<ScanRow> & { balances: ScanRow["balances"] }): ScanRow => ({
  entry: { address: A, label: "", line: 1 } as ScanRow["entry"],
  chain: "ethereum",
  status: "ok",
  type: "wallet",
  block: "1",
  ...p,
});

describe("gas check", () => {
  it("prices one token transfer per chain, adding the rollup data fee", () => {
    const needs = gasNeeds([
      { chain: "ethereum", speeds: { average: 2 }, l1Fees: null },
      { chain: "base", speeds: { average: 0.01 }, l1Fees: { sendToken: 1000.4 } },
      { chain: "bad", speeds: { average: Number.NaN }, l1Fees: null },
    ]);
    expect(needs).toEqual({ ethereum: 130_000_000_000_000n, base: 650_000_000_000n + 1001n });
  });

  it("tells enough, short and unknown apart", () => {
    const needs = { ethereum: 100n };
    expect(gasState(row({ balances: { native: "100" } }), needs)).toBe("enough");
    expect(gasState(row({ balances: { native: "99" } }), needs)).toBe("short");
    expect(gasState(row({ balances: { native: null } }), needs)).toBe("unknown");
    expect(gasState(row({ balances: { native: "5" }, status: "failed" }), needs)).toBe("unknown");
    expect(gasState(row({ balances: { native: "5" }, chain: "bsc" }), needs)).toBe("unknown");
  });

  it("knows when a wallet holds tokens", () => {
    expect(holdsTokens(row({ balances: { native: "0", [T]: "5" } }))).toBe(true);
    expect(holdsTokens(row({ balances: { native: "9", [T]: "0", [U]: null } }))).toBe(false);
  });
});

describe("token discovery", () => {
  const chunk = (p: Partial<DiscoverChunk>): DiscoverChunk => ({
    chain: "ethereum",
    wallets: 2,
    failed: 0,
    truncated: 0,
    tokens: [],
    ...p,
  });
  const token = { name: "Tether", symbol: "USDT", decimals: 6, spam: false };

  it("adds up holders and amounts across chunks", () => {
    let state = addChunk(
      emptyDiscovery(),
      chunk({ tokens: [{ address: T, ...token, holders: 2, total: "3000000" }], failed: 1 }),
    );
    state = addChunk(
      state,
      chunk({ tokens: [{ address: T.toUpperCase().replace("0X", "0x"), ...token, holders: 1, total: "1000000" }] }),
    );
    expect(state.wallets).toEqual({ ethereum: 4 });
    expect(state.failed).toEqual({ ethereum: 1 });
    expect(Object.values(state.tokens)).toEqual([
      expect.objectContaining({ holders: 3, total: "4000000", symbol: "USDT", usd: null }),
    ]);
  });

  it("ranks by holders with spam last, prices the readable ones and builds a scan column", () => {
    let state = addChunk(
      emptyDiscovery(),
      chunk({
        tokens: [
          { address: T, ...token, holders: 1, total: "2000000" },
          { address: U, name: "Visit x.com", symbol: "CLAIM", decimals: 18, spam: true, holders: 5, total: "1" },
          { address: B, name: null, symbol: null, decimals: null, spam: false, holders: 3, total: "7" },
        ],
      }),
    );
    expect(ranked(state, "ethereum", false).map((t) => t.address)).toEqual([B, T]);
    expect(ranked(state, "ethereum", true).map((t) => t.address)).toEqual([B, T, U]);
    expect(toPrice(state, "ethereum")).toEqual([T]);
    state = withPrices(state, "ethereum", { [T.toLowerCase()]: 1 });
    const usdt = ranked(state, "ethereum", false)[1]!;
    expect(usdt.usd).toBe(2);
    expect(assetFor(usdt)).toEqual({
      key: T.toLowerCase(),
      symbol: "USDT",
      name: "Tether",
      chains: { ethereum: { address: T, decimals: 6 } },
    });
    expect(assetFor(ranked(state, "ethereum", false)[0]!)).toBeNull();
    expect(inScan(usdt, [assetFor(usdt)!])).toBe(true);
    expect(inScan(usdt, [{ ...assetFor(usdt)!, chains: { bsc: { address: T, decimals: 6 } } }])).toBe(false);
  });

  it("samples distinct readable wallets per chain", () => {
    const rows = [
      row({ balances: {} }),
      row({
        balances: {},
        entry: { address: A.toUpperCase().replace("0X", "0x"), label: "", line: 2 } as ScanRow["entry"],
      }),
      row({ balances: {}, entry: { address: B, label: "", line: 3 } as ScanRow["entry"], status: "failed" }),
      row({ balances: {}, entry: { address: B, label: "", line: 3 } as ScanRow["entry"], chain: "bsc" }),
      row({ balances: {}, entry: { address: T, label: "", line: 4 } as ScanRow["entry"], chain: "bsc" }),
    ];
    expect(sampleWallets(rows, ["ethereum", "bsc"], 1)).toEqual({ ethereum: [A], bsc: [B] });
    expect(sampleWallets(rows, ["ethereum", "bsc"], 5)).toEqual({ ethereum: [A], bsc: [B, T] });
  });
});

describe("discovery runs", () => {
  it("allows wallets × chains look-ups, only for their owner and chains, for 30 minutes", async () => {
    const { startRun, takeFromRun, hasRun, RUN_MS } = await import("@/server/batch-scan/discover");
    const id = startRun("v:me", ["ethereum", "bsc"], 3, 1_000);
    expect(takeFromRun(id, "v:other", "ethereum", 1, 1_000)).toBe("gone");
    expect(takeFromRun(id, "v:me", "base", 1, 1_000)).toBe("chain");
    expect(takeFromRun(id, "v:me", "ethereum", 3, 1_000)).toBe("ok");
    expect(takeFromRun(id, "v:me", "bsc", 3, 1_000)).toBe("ok");
    expect(takeFromRun(id, "v:me", "bsc", 1, 1_000)).toBe("spent");
    expect(hasRun(id, "v:me", 1_000)).toBe(true);
    expect(hasRun(id, "v:me", 1_000 + RUN_MS)).toBe(false);
    expect(takeFromRun("0".repeat(32), "v:me", "bsc", 1, 1_000)).toBe("gone");
  });
});

describe("discovery runs give back what failed", () => {
  it("returns look-ups and the day's search once", async () => {
    const { startRun, takeFromRun, giveBackToRun, claimRefund } = await import("@/server/batch-scan/discover");
    const id = startRun("v:x", ["ethereum"], 2, 1_000);
    expect(takeFromRun(id, "v:x", "ethereum", 2, 1_000)).toBe("ok");
    expect(takeFromRun(id, "v:x", "ethereum", 1, 1_000)).toBe("spent");
    giveBackToRun(id, 2);
    expect(takeFromRun(id, "v:x", "ethereum", 2, 1_000)).toBe("ok");
    expect(claimRefund(id)).toBe(true);
    expect(claimRefund(id)).toBe(false);
  });
});
