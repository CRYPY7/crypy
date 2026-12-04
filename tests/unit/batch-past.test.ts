/** Batch Scanner: balances at a past date or block (Pro). */
import { describe, expect, it, vi } from "vitest";
import type { Reader } from "@/lib/batch-scan/engine";
import { NoStateError, readBatchBalances } from "@/lib/batch-scan/read";
import { pastTimeOf } from "@/modules/tools/batch-balance/extras";
import { ScanManager } from "@/server/batch-scan/jobs";

vi.mock("server-only", () => ({}));

const wallets = Array.from({ length: 12 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}`);

describe("past-date scans", () => {
  it("reads a datetime-local value as UTC", () => {
    expect(pastTimeOf("2024-01-31T14:30")).toBe(Date.parse("2024-01-31T14:30:00Z") / 1000);
    expect(pastTimeOf("2024-01-31")).toBeNull();
    expect(pastTimeOf("")).toBeNull();
  });

  it("reads every row of a chain at the block asked for, with the past readers", async () => {
    const blocksAsked: (string | undefined)[] = [];
    const pastFlags: boolean[] = [];
    const reader: Reader = {
      id: "archive",
      async read(list, tokens, block) {
        blocksAsked.push(block);
        return {
          block: block ?? "999",
          rows: list.map((address) => ({ address, type: "wallet", native: "5", tokens: tokens.map(() => "1") })),
        };
      },
    };
    const m = new ScanManager(
      { maxRunning: 1, maxQueued: 1, maxWallets: 100, dailyWallets: 1_000 },
      {
        readersFor: (_chain, past) => {
          pastFlags.push(past);
          return [reader];
        },
        checkTokens: async (_c, tokens) => ({ tokens, notOnChain: [] }),
        pricesFor: async () => null,
        engine: { crossCheck: false },
      },
    );
    const created = m.create("v", {
      chains: ["ethereum", "bsc"],
      addresses: wallets,
      tokens: {},
      at: { ethereum: "123" },
    });
    if (!("jobId" in created) || !created.jobId) throw new Error("not created");
    const id = created.jobId;
    const end = Date.now() + 5_000;
    while (m.view(id)!.status !== "done" && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    const view = m.view(id)!;
    expect(view.status).toBe("done");
    const ethBlocks = new Set(view.rows.filter((r) => r.chain === "ethereum").map((r) => r.block));
    expect([...ethBlocks]).toEqual(["123"]);
    expect(view.rows.filter((r) => r.chain === "bsc").every((r) => r.block === "999")).toBe(true);
    expect(pastFlags.sort()).toEqual([false, true]);
    expect(blocksAsked).toContain("123");
  });

  it("refuses to fall back to the latest block when the node has no old state", async () => {
    const pruned = Object.assign(new Error("missing trie node abc"), {});
    const client = {
      chain: { contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } } },
      multicall: async () => {
        throw pruned;
      },
      call: async () => {
        throw pruned;
      },
      getBlockNumber: async () => 999n,
    };
    await expect(readBatchBalances(client as never, [wallets[0]!], [], 123n, undefined, true)).rejects.toBeInstanceOf(
      NoStateError,
    );
  });

  it("rests a node without the old state for a long while", async () => {
    const { toReadError } = await import("@/server/batch-scan/readers");
    const error = toReadError(new NoStateError());
    expect(error.kind).toBe("rate-limited");
    expect(error.retryAfterMs).toBe(30 * 60_000);
  });
});
