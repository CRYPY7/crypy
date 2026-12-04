/** Past-date scan on real nodes (no Alchemy needed on Ethereum: dRPC keeps old state). LIVE=1 pnpm test … */
import { describe, expect, it, vi } from "vitest";
import { getChain } from "@/config/chains";
import { scanChain } from "@/lib/batch-scan/engine";
import { scanReaders } from "@/server/batch-scan/readers";

vi.mock("server-only", () => ({}));

const live = process.env.LIVE === "1";

describe.skipIf(!live)("past-date scan (live)", { timeout: 120_000 }, () => {
  it("reads Ethereum balances at an old block, every row at that block", async () => {
    const rows: { block: string; native: string | null }[] = [];
    const state = await scanChain({
      readers: scanReaders(getChain("ethereum")!, true),
      addresses: ["0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "0x000000000000000000000000000000000000dEaD"],
      tokens: [],
      block: String(0x1200000),
      signal: new AbortController().signal,
      crossCheck: false,
      onRows: (list, block) => rows.push(...list.map((r) => ({ block, native: r.native }))),
    });
    expect(state.read).toBe(2);
    expect(rows.every((r) => r.block === String(0x1200000))).toBe(true);
    // Vitalik's balance at that block (read independently on 2026-12-04).
    expect(rows[0]?.native === "114468257179009447638" || rows[1]?.native === "114468257179009447638").toBe(true);
  });
});
