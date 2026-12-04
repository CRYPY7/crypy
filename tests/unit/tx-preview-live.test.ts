/**
 * Transaction Preview live checks (eth_simulateV1 on real public nodes). Run with:
 *   LIVE=1 pnpm test tests/unit/tx-preview-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { getChain } from "@/config/chains";
import { previewTransaction } from "@/server/tx-preview/service";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";
const eth = getChain("ethereum")!;
const bsc = getChain("bsc")!;
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const BINANCE_HOT = "0xF977814e90dA44bFA03b6295A0616a897441aceC";
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";

describe.skipIf(!live)("transaction preview (live)", { timeout: 60_000 }, () => {
  it("shows a plain coin send leaving the wallet", async () => {
    const p = await previewTransaction(eth, {
      from: VITALIK,
      to: "0x000000000000000000000000000000000000dEaD",
      value: 10n ** 15n,
      data: "0x",
      gas: null,
      delegation: false,
    });
    expect(p.status).toBe("success");
    expect(p.toKind).toBe("wallet");
    expect(p.changes).toEqual([
      expect.objectContaining({ token: "native", direction: "out", amount: "1000000000000000", symbol: "ETH" }),
    ]);
    expect(p.findings.map((f) => f.key)).toContain("plainSend");
    expect(p.verdict).toBe("noSigns");
  });

  it("flags an unlimited approval and names the token", async () => {
    const p = await previewTransaction(eth, {
      from: VITALIK,
      to: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      value: 0n,
      data: `0x095ea7b3000000000000000000000000${PERMIT2.slice(2).toLowerCase()}${"f".repeat(64)}`,
      gas: null,
      delegation: false,
    });
    expect(p.status).toBe("success");
    expect(p.approvals[0]).toMatchObject({ kind: "amount", unlimited: true, symbol: "USDT" });
    expect(p.functionName).toBe("approve");
    expect(p.verdict).toBe("danger");
  });

  it("shows wrapping as the coin out and WETH in", async () => {
    const p = await previewTransaction(eth, {
      from: VITALIK,
      to: WETH,
      value: 10n ** 16n,
      data: "0xd0e30db0",
      gas: null,
      delegation: false,
    });
    expect(p.changes.map((c) => [c.symbol, c.direction])).toEqual([
      ["ETH", "out"],
      ["WETH", "in"],
    ]);
    expect(p.changes[0]!.usd).toBeGreaterThan(0);
  });

  it("reports a revert with its reason (BSC)", async () => {
    const p = await previewTransaction(bsc, {
      from: BINANCE_HOT,
      to: "0x55d398326f99059fF775485246999027B3197955",
      value: 0n,
      data: `0xa9059cbb${"0".repeat(60)}dead${"f".repeat(64)}`,
      gas: null,
      delegation: false,
    });
    expect(p.status).toBe("reverted");
    expect(p.findings.map((f) => f.key)).toContain("reverted");
  });
});
