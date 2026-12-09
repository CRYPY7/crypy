import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const TOKEN = "0x" + "1".repeat(40);
const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const ZERO = "0x" + "0".repeat(40);

const state = vi.hoisted(() => ({ calls: [] as string[], budgetFrom: Infinity, pagesRead: 0 }));

vi.mock("@/server/chains/evm/providers", () => {
  class BudgetExhaustedError extends Error {}
  return {
    BudgetExhaustedError,
    alchemyProvider: () => ({ name: "alchemy", url: "https://alchemy.test" }),
    alchemyUnits: () => 1,
    budgetExhausted: () => state.pagesRead >= state.budgetFrom,
    recordUsage: () => {},
    archiveClient: () => null,
    getEvmClient: () => ({
      getBlockNumber: async () => 1_000n,
      readContract: async () => 300n,
      multicall: async ({ contracts }: { contracts: unknown[] }) => contracts.map(() => ({ status: "failure" })),
    }),
  };
});
vi.mock("@/server/chains/evm/alchemy-pace", () => ({ waitForAlchemy: async () => {}, noteAlchemyLimited: () => {} }));
vi.mock("@/server/chains/evm/token-details", () => ({
  evmTokenDetails: async () => new Map([[TOKEN, { name: "Test", symbol: "TST", decimals: 0 }]]),
}));
vi.mock("@/server/chains/evm/security/address-labels", () => ({ addressLabels: async () => new Map() }));
vi.mock("@/lib/batch-scan/read", () => ({
  accountTypes: async (_c: unknown, list: string[]) => list.map(() => "wallet"),
}));
vi.mock("@/server/outcomes/record", () => ({ recordOutcome: () => {} }));
vi.mock("@/server/saved/store", () => ({ readSavedOne: async () => undefined, saveResults: async () => {} }));

const transfer = (from: string, to: string, value: number, block: number) => ({
  from,
  to,
  blockNum: `0x${block.toString(16)}`,
  rawContract: { address: TOKEN, value: `0x${value.toString(16)}` },
  metadata: { blockTimestamp: "2026-01-01T00:00:00Z" },
});
const PAGES = [
  { transfers: [transfer(ZERO, A, 200, 5)], pageKey: "p2" },
  { transfers: [transfer(ZERO, B, 100, 6)], pageKey: "p3" },
  { transfers: [transfer(A, B, 50, 7)] },
];

vi.mock("@/server/http/limit", () => ({
  limitedFetch: async (_url: string, init: { body: string }) => {
    const params = JSON.parse(init.body).params[0];
    let result: unknown;
    if (params.order === "desc") result = { transfers: [...PAGES].reverse().flatMap((p) => p.transfers) };
    else if (params.maxCount === "0x1") result = { transfers: [PAGES[0]!.transfers[0]], pageKey: "more" };
    else {
      const index = params.pageKey ? Number(params.pageKey.slice(1)) - 1 : 0;
      state.pagesRead++;
      result = PAGES[index];
    }
    state.calls.push(`${params.order}:${params.pageKey ?? "-"}:${params.maxCount}`);
    return { ok: true, status: 200, json: async () => ({ result }) };
  },
}));

import { getChain } from "@/config/chains";
import {
  existingSnapshot,
  resetSnapshots,
  sampleTransfers,
  snapshotFor,
  startSnapshot,
} from "@/server/holder-snapshot/service";
import { estimateTransfers } from "@/lib/holder-snapshot/estimate";

async function settle(id: string) {
  for (let i = 0; i < 200; i++) {
    const job = snapshotFor(id, "v:test")!;
    if (job.status === "done" || job.status === "failed") return job;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("job didn't finish");
}

describe("holder snapshot jobs: estimate cache and resume (task 8b)", () => {
  beforeEach(() => {
    resetSnapshots();
    state.calls = [];
    state.budgetFrom = Infinity;
    state.pagesRead = 0;
  });
  const chain = getChain("bsc")!;

  it("estimates from two small reads and reuses the answer", async () => {
    const sample = await sampleTransfers(chain, TOKEN, 1_000n);
    expect(sample).toEqual({ firstBlock: 5n, count: 3, oldestBlock: 5n, more: false });
    expect(estimateTransfers(sample!, 1_000n)).toEqual({ transfers: 3, exact: true });
    await sampleTransfers(chain, TOKEN, 1_000n);
    expect(state.calls).toHaveLength(2);
  });

  it("carries on from the page where an earlier attempt stopped", async () => {
    state.budgetFrom = 1; // the second page finds today's allowance used up
    const first = await settle(startSnapshot("v:test", chain, TOKEN, 900n, { now: false, charged: true }));
    expect(first.status).toBe("failed");
    expect(first.error).toBe("budget");
    expect(state.pagesRead).toBe(1);

    state.budgetFrom = Infinity;
    state.calls = [];
    const again = await settle(startSnapshot("v:test", chain, TOKEN, 900n, { now: false, charged: true }));
    expect(again.status).toBe("done");
    // Page 1 wasn't read again.
    expect(state.calls.filter((c) => c.startsWith("asc:")).map((c) => c.split(":")[1])).toEqual(["p2", "p3"]);
    expect(again.carried).toBe(1);
    expect(again.result!.rows.map((r) => [r.address.toLowerCase(), r.balance])).toEqual([
      [A, "150"],
      [B, "150"],
    ]);
    // The finished snapshot is shared for the same block (no new read).
    expect(existingSnapshot("bsc", TOKEN, { block: 900n })).toBe(again.id);
  });
});
