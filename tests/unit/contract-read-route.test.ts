import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  taken: [] as string[],
  allow: true,
  pastPerDay: 0,
  archive: true,
  calls: [] as { blockNumber?: bigint }[],
  counted: [] as string[],
}));

vi.mock("@/server/plans/daily", () => ({
  takeDailyLookup: async (_request: unknown, limit: string) => {
    state.taken.push(limit);
    return state.allow;
  },
  dailyLookupUsage: async () => ({ used: state.taken.length, max: 10 }),
}));
vi.mock("@/server/plans/access", () => ({
  requestAccess: async () => ({ limits: { pastReadsPerDay: state.pastPerDay } }),
}));
vi.mock("@/server/contracts/metrics", () => ({
  countContractUse: (metric: string, chain: string) => state.counted.push(`${metric}:${chain}`),
}));
vi.mock("@/server/outcomes/record", () => ({ observe: (_tool: string, run: () => Promise<unknown>) => run() }));
vi.mock("@/server/rate-limit", () => ({
  clientKey: () => "test",
  searchLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
}));
vi.mock("@/server/chains/evm/block-time", () => ({
  evmBlockAtTime: async () => ({ block: 500, time: 1_600_000_000, estimate: false }),
}));
const client = {
  readContract: async (args: { blockNumber?: bigint }) => {
    state.calls.push(args);
    return 6;
  },
  call: async (args: { blockNumber?: bigint }) => {
    state.calls.push(args);
    return { data: "0x01" };
  },
  getBlockNumber: async () => 1_000n,
  getCode: async () => "0x",
};
vi.mock("@/server/chains/evm/providers", () => ({
  getEvmClient: () => client,
  archiveClient: () => (state.archive ? client : null),
}));
vi.mock("@/server/contracts/abi", () => ({
  contractAbi: async () => ({
    status: "verified",
    abi: {
      name: "T",
      functions: [
        {
          type: "function",
          name: "decimals",
          stateMutability: "view",
          inputs: [],
          outputs: [{ name: "", type: "uint8" }],
        },
        {
          type: "function",
          name: "balanceOf",
          stateMutability: "view",
          inputs: [{ name: "a", type: "address" }],
          outputs: [{ name: "", type: "uint256" }],
        },
      ],
    },
  }),
}));

import { POST } from "@/app/api/v1/contract/read/route";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const post = (body: unknown) =>
  POST(new NextRequest("https://crypy.org/api/v1/contract/read", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.taken = [];
  state.allow = true;
  state.pastPerDay = 0;
  state.archive = true;
  state.calls = [];
  state.counted = [];
});

describe("contract read limits", () => {
  it("doesn't count the automatic no-input reads made when a contract opens", async () => {
    const response = await post({
      chain: "bsc",
      address: ADDRESS,
      auto: true,
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(response.status).toBe(200);
    expect(state.taken).toEqual([]);
    expect(state.counted).toEqual([]);
  });

  it("refuses an automatic read with inputs (so the free path can't be used for any read)", async () => {
    const response = await post({
      chain: "bsc",
      address: ADDRESS,
      auto: true,
      calls: [{ signature: "balanceOf(address)", args: [ADDRESS] }],
    });
    expect(response.status).toBe(400);
  });

  it("counts a read a person starts, and refuses when today's reads are used", async () => {
    const ok = await post({
      chain: "bsc",
      address: ADDRESS,
      calls: [{ signature: "balanceOf(address)", args: [ADDRESS] }],
    });
    const body = (await ok.json()) as { data: { usage: unknown; results: { ok: boolean }[] } };
    expect(body.data.results[0]!.ok).toBe(true);
    expect(body.data.usage).toEqual({ used: 1, max: 10 });
    expect(state.taken).toEqual(["contractReadsPerDay"]);
    expect(state.counted).toEqual(["read:bsc"]);
    state.allow = false;
    const refused = await post({ chain: "bsc", address: ADDRESS, calls: [{ signature: "decimals()", args: [] }] });
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("DAILY_LIMIT");
  });

  it("reads at a past block for Pro only, on the archive node, with its own daily cap", async () => {
    const free = await post({
      chain: "bsc",
      address: ADDRESS,
      at: { block: 10 },
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(free.status).toBe(403);
    expect(((await free.json()) as { error: { reason: string } }).error.reason).toBe("PRO_ONLY");

    state.pastPerDay = 200;
    const past = await post({
      chain: "bsc",
      address: ADDRESS,
      at: { block: 10 },
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(past.status).toBe(200);
    expect(state.calls.at(-1)?.blockNumber).toBe(10n);
    expect(state.taken).toEqual(["pastReadsPerDay"]);
    expect(((await past.json()) as { data: { block: number } }).data.block).toBe(10);

    const byDate = await post({
      chain: "bsc",
      address: ADDRESS,
      at: { time: 1_600_000_000 },
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(((await byDate.json()) as { data: { block: number } }).data.block).toBe(500);

    const future = await post({
      chain: "bsc",
      address: ADDRESS,
      at: { block: 5_000 },
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(((await future.json()) as { error: { reason: string } }).error.reason).toBe("FUTURE");

    state.archive = false;
    const none = await post({
      chain: "bsc",
      address: ADDRESS,
      at: { block: 10 },
      calls: [{ signature: "decimals()", args: [] }],
    });
    expect(((await none.json()) as { error: { reason: string } }).error.reason).toBe("NO_ARCHIVE");
  });

  it("reads a guessed function from unverified bytecode as a plain call and shows the raw answer", async () => {
    const response = await post({
      chain: "bsc",
      address: ADDRESS,
      calls: [
        {
          signature: "mystery()",
          args: [],
          fn: { type: "function", name: "mystery", stateMutability: "view", inputs: [], outputs: [] },
        },
      ],
    });
    const body = (await response.json()) as { data: { results: { ok: boolean; fields: unknown[] }[] } };
    expect(body.data.results[0]).toEqual({
      signature: "mystery()",
      ok: true,
      fields: [{ name: "raw", type: "bytes", value: { kind: "bytes", value: "0x01" } }],
    });
  });
});
