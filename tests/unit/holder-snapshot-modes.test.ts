import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { airdropList, keepRow, parseAmount } from "@/lib/holder-snapshot/airdrop";
import { BIG_FACTOR, chooseMode, estimateTransfers, snapshotProgress } from "@/lib/holder-snapshot/estimate";
import { SNAPSHOT_MAX_TRANSFERS } from "@/lib/holder-snapshot/fallback";
import type { HolderRow } from "@/lib/holder-snapshot/replay";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  sample: null as null | { firstBlock: bigint | null; count: number; oldestBlock: bigint | null; more: boolean },
  remembered: 0,
  taken: 0,
  returned: 0,
  started: 0,
  refund: true,
  tier: "free" as "visitor" | "free" | "pro",
  goplus: "ok" as "ok" | "unavailable",
}));

vi.mock("@/server/holder-snapshot/service", () => ({
  SnapshotBusy: class extends Error {},
  snapshotAvailability: () => "ok",
  knownTooBig: async () => false,
  activeJobOf: () => null,
  existingSnapshot: () => null,
  joinSnapshot: () => {},
  sampleTransfers: async () => state.sample,
  rememberTooBig: () => {
    state.remembered++;
  },
  snapshotsOf: () => [],
  startSnapshot: () => {
    state.started++;
    return "f".repeat(32);
  },
  snapshotFor: () => ({ id: "f".repeat(32), status: "running" }),
  cancelSnapshot: () => state.refund,
  claimRefund: () => false,
  unlockSnapshot: () => {},
}));
vi.mock("@/server/plans/access", () => ({
  requestAccess: async () => ({ subject: "v:test", tier: state.tier, limits: { snapshotsPerDay: 10 } }),
  takeUse: async () => {
    state.taken++;
    return true;
  },
  returnUse: async () => {
    state.returned++;
  },
}));
vi.mock("@/server/rate-limit", () => ({
  clientKey: () => "test",
  scanStartLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
  scanPollLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
  searchLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
  accountLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
}));
vi.mock("@/server/auth/request", () => ({ sameOrigin: () => ({ ok: true }) }));
vi.mock("@/server/chains/evm/block-time", () => ({ evmBlockAtTime: async () => null }));
vi.mock("@/server/chains/evm/providers", () => ({ getEvmClient: () => ({ getBlockNumber: async () => 10_000n }) }));
vi.mock("@/server/plans/credits", () => ({ takeScanCredits: async () => true, returnScanCredits: async () => {} }));
vi.mock("@/server/plans/usage", () => ({ recordUsage: async () => {} }));
vi.mock("@/server/services/top-holders", () => ({
  goPlusTopHolders: async () =>
    state.goplus === "ok" ? { status: "ok", source: "goplus", rows: [], block: "9000" } : { status: "unavailable" },
}));

const TOKEN = "0x" + "1".repeat(40);
const row = (over: Partial<HolderRow>): HolderRow => ({
  rank: 1,
  address: "0x" + "a".repeat(40),
  balance: "0",
  share: null,
  type: "wallet",
  label: null,
  labelName: null,
  corrected: false,
  ...over,
});

describe("holder snapshot estimate (task 8b)", () => {
  it("is exact when the newest page is the whole history", () => {
    expect(estimateTransfers({ firstBlock: 10n, count: 420, oldestBlock: 10n, more: false }, 1_000n)).toEqual({
      transfers: 420,
      exact: true,
    });
    expect(estimateTransfers({ firstBlock: null, count: 0, oldestBlock: null, more: false }, 1_000n)).toEqual({
      transfers: 0,
      exact: true,
    });
  });
  it("stretches the recent rate over the token's life", () => {
    // 1,000 transfers in the last 100 blocks; the token is 100,000 blocks old.
    const e = estimateTransfers({ firstBlock: 900_001n, count: 1_000, oldestBlock: 999_901n, more: true }, 1_000_000n);
    expect(e.exact).toBe(false);
    expect(e.transfers).toBe(1_000_000);
    // Never below what was seen.
    expect(
      estimateTransfers({ firstBlock: 999_990n, count: 1_000, oldestBlock: 999_990n, more: true }, 1_000_000n)
        .transfers,
    ).toBe(1_001);
  });
  it("chooses the full replay or the big-token list", () => {
    const exact = (transfers: number) => ({
      estimate: { transfers, exact: true },
      holderCount: null,
      knownTooBig: false,
    });
    expect(chooseMode(exact(1_000))).toBe("full");
    expect(chooseMode(exact(SNAPSHOT_MAX_TRANSFERS + 1))).toBe("big");
    const rough = (transfers: number) => ({
      estimate: { transfers, exact: false },
      holderCount: null,
      knownTooBig: false,
    });
    // Rough estimates get room: up to 1.5x the limit still tries.
    expect(chooseMode(rough(SNAPSHOT_MAX_TRANSFERS * 1.2))).toBe("full");
    expect(chooseMode(rough(SNAPSHOT_MAX_TRANSFERS * BIG_FACTOR + 1))).toBe("big");
    expect(chooseMode({ estimate: null, holderCount: null, knownTooBig: false })).toBe("full");
    expect(chooseMode({ estimate: null, holderCount: null, knownTooBig: true })).toBe("big");
    expect(chooseMode({ estimate: null, holderCount: SNAPSHOT_MAX_TRANSFERS + 1, knownTooBig: false })).toBe("big");
  });
  it("shows progress under 100% and a time left from the speed", () => {
    expect(snapshotProgress({ transfers: 50, estimate: null, startedAt: 0, now: 1 })).toEqual({
      share: null,
      etaSec: null,
    });
    expect(snapshotProgress({ transfers: 5_000, estimate: 4_000, startedAt: 0, now: 10_000 }).share).toBe(0.99);
    // 10,000 read in 10 s, 30,000 left: 30 s.
    expect(snapshotProgress({ transfers: 10_000, estimate: 40_000, startedAt: 0, now: 10_000 })).toEqual({
      share: 0.25,
      etaSec: 30,
    });
    // Carried-over transfers don't count toward the speed: 5,000 read in 10 s, 30,000 left: 60 s.
    expect(
      snapshotProgress({ transfers: 10_000, estimate: 40_000, startedAt: 0, now: 10_000, carried: 5_000 }).etaSec,
    ).toBe(60);
  });
});

describe("holder snapshot filters and airdrop helper (task 8b)", () => {
  const rows = [
    row({ address: "0x1", balance: "500", label: "pool" }),
    row({ address: "0x2", balance: "300" }),
    row({ address: "0x3", balance: "200", label: "burn" }),
    row({ address: "0x4", balance: "100", type: "contract" }),
    row({ address: "0x5", balance: "50", label: "exchange" }),
    row({ address: "0x6", balance: "9" }),
  ];
  it("hides contracts, pools and lockers, and burn addresses on request", () => {
    const keep = (hide: { contracts: boolean; pools: boolean; burn: boolean }) =>
      rows.filter((r) => keepRow(r, hide)).map((r) => r.address);
    expect(keep({ contracts: false, pools: false, burn: false })).toHaveLength(6);
    expect(keep({ contracts: true, pools: false, burn: false })).not.toContain("0x4");
    expect(keep({ contracts: false, pools: true, burn: false })).not.toContain("0x1");
    expect(keep({ contracts: false, pools: false, burn: true })).not.toContain("0x3");
  });
  it("reads typed amounts exactly", () => {
    expect(parseAmount("", 18)).toBe(0n);
    expect(parseAmount("1.5", 6)).toBe(1_500_000n);
    expect(parseAmount("100", 0)).toBe(100n);
    expect(parseAmount("0.1000", 2)).toBe(10n);
    expect(parseAmount("0.001", 2)).toBeNull();
    expect(parseAmount("1,5", 6)).toBeNull();
    expect(parseAmount("-1", 6)).toBeNull();
  });
  it("lists people above the minimum with their total", () => {
    expect(airdropList(rows, { min: 10n, people: true })).toEqual({ rows: [rows[1]], total: 300n });
    expect(airdropList(rows, { min: 0n, people: false }).total).toBe(1_159n);
  });
});

describe("holder snapshot: what is counted (task 8b)", () => {
  beforeEach(() => {
    Object.assign(state, {
      sample: null,
      remembered: 0,
      taken: 0,
      returned: 0,
      started: 0,
      refund: true,
      tier: "free",
      goplus: "ok",
    });
  });
  const post = (url: string, body: unknown) =>
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });

  it("a token estimated too big is refused before anything is counted, with the block for the past-date offer", async () => {
    const { POST } = await import("@/app/api/v1/holder-snapshots/route");
    state.sample = { firstBlock: 1n, count: 1_000, oldestBlock: 8_990n, more: true };
    const json = await (
      await POST(post("/api/v1/holder-snapshots", { chain: "bsc", token: TOKEN, at: { block: "9000" } }))
    ).json();
    expect(json.data).toMatchObject({ refused: "too-many", mode: "big", block: "9000" });
    expect(state.taken).toBe(0);
    expect(state.started).toBe(0);
    // A rough estimate isn't remembered as too big; an exact one is.
    expect(state.remembered).toBe(0);
    state.sample = { firstBlock: 1n, count: SNAPSHOT_MAX_TRANSFERS + 5, oldestBlock: 1n, more: false };
    await POST(post("/api/v1/holder-snapshots", { chain: "bsc", token: TOKEN }));
    expect(state.remembered).toBe(1);
  });

  it("a small token starts a counted snapshot with its estimate", async () => {
    const { POST } = await import("@/app/api/v1/holder-snapshots/route");
    state.sample = { firstBlock: 1n, count: 300, oldestBlock: 1n, more: false };
    const json = await (await POST(post("/api/v1/holder-snapshots", { chain: "bsc", token: TOKEN }))).json();
    expect(json.data.shared).toBe(false);
    expect(state.taken).toBe(1);
    expect(state.started).toBe(1);
  });

  it("a cancelled snapshot gives the daily snapshot back", async () => {
    const { POST } = await import("@/app/api/v1/holder-snapshots/[id]/route");
    const id = "f".repeat(32);
    const json = await (
      await POST(post(`/api/v1/holder-snapshots/${id}`, { action: "cancel" }), { params: Promise.resolve({ id }) })
    ).json();
    expect(json.data).toEqual({ cancelled: true });
    expect(state.returned).toBe(1);
    state.refund = false;
    await POST(post(`/api/v1/holder-snapshots/${id}`, { action: "cancel" }), { params: Promise.resolve({ id }) });
    expect(state.returned).toBe(1);
  });

  it("today's largest holders at a past block: Pro only, counted, and given back when it can't be read", async () => {
    const { POST } = await import("@/app/api/v1/token-holders/route");
    const ask = () => POST(post("/api/v1/token-holders", { chain: "bsc", token: TOKEN, block: "9000" }));
    expect((await (await ask()).json()).data).toEqual({ refused: "pro" });
    expect(state.taken).toBe(0);
    state.tier = "pro";
    expect((await (await ask()).json()).data.status).toBe("ok");
    expect([state.taken, state.returned]).toEqual([1, 0]);
    state.goplus = "unavailable";
    await ask();
    expect([state.taken, state.returned]).toEqual([2, 1]);
    const future = await POST(post("/api/v1/token-holders", { chain: "bsc", token: TOKEN, block: "20000" }));
    expect((await future.json()).data).toEqual({ refused: "future" });
    expect(state.taken).toBe(2);
  });

  it("GoPlus's list now stays free", async () => {
    const { POST } = await import("@/app/api/v1/token-holders/route");
    await POST(post("/api/v1/token-holders", { chain: "bsc", token: TOKEN }));
    expect(state.taken).toBe(0);
  });
});
