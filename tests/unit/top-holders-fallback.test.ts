import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({ tooBig: false, taken: 0, started: 0 }));

vi.mock("@/server/holder-snapshot/service", () => ({
  SnapshotBusy: class extends Error {},
  snapshotAvailability: () => "ok",
  knownTooBig: async () => state.tooBig,
  activeJobOf: () => null,
  existingSnapshot: () => null,
  joinSnapshot: () => {},
  sampleTransfers: async () => null,
  rememberTooBig: () => {},
  snapshotsOf: () => [],
  startSnapshot: () => {
    state.started++;
    return "job-1";
  },
  typesAt: async (_c: unknown, addresses: string[]) => addresses.map(() => "wallet"),
}));
vi.mock("@/server/plans/access", () => ({
  requestAccess: async () => ({ subject: "v:test", limits: { snapshotsPerDay: 1 } }),
  takeUse: async () => {
    state.taken++;
    return true;
  },
  returnUse: async () => {},
}));
vi.mock("@/server/rate-limit", () => ({
  clientKey: () => "test",
  scanStartLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
  searchLimiter: () => ({ allowed: true, retryAfterSeconds: 0 }),
}));
vi.mock("@/server/auth/request", () => ({ sameOrigin: () => ({ ok: true }) }));
vi.mock("@/server/chains/evm/block-time", () => ({ evmBlockAtTime: async () => null }));

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const C = "0x" + "c".repeat(40);
const D = "0x" + "d".repeat(40);
const TOKEN = "0x" + "1".repeat(40);

vi.mock("@/server/chains/evm/providers", () => ({
  getEvmClient: () => ({
    getBlockNumber: async () => 1_000n,
    readContract: async () => 1_000n,
    multicall: async ({ contracts }: { contracts: { args: [string] }[] }) =>
      contracts.map(({ args: [who] }) =>
        who === C ? { status: "failure" } : { status: "success", result: who === A ? 100n : who === B ? 400n : 0n },
      ),
  }),
}));
vi.mock("@/server/chains/evm/token-details", () => ({
  evmTokenDetails: async () => new Map([[TOKEN, { name: "Test", symbol: "TST", decimals: 18 }]]),
}));
vi.mock("@/server/chains/evm/security/address-labels", () => ({
  addressLabels: async () => new Map([[B, { label: "pool", name: "PancakeSwap v2" }]]),
}));
vi.mock("@/server/security/external", () => ({
  goPlusTokenWithHolders: async () => ({
    status: "ok",
    facts: { fetchedAt: 1_700_000_000_000, holders: { count: 2_000_000 } },
    leads: { lpHolders: [], pairs: [] },
    holders: {
      holders: [
        { address: A, percent: 0.2, isContract: false, isLocked: false, tag: null },
        { address: B, percent: 0.3, isContract: true, isLocked: false, tag: "PancakeSwap" },
        { address: C, percent: 0.05, isContract: true, isLocked: true, tag: "UNCX" },
        { address: D, percent: 0.01, isContract: false, isLocked: false, tag: null },
      ],
      owner: A,
      creator: null,
    },
  }),
}));

import {
  FALLBACK_ERRORS,
  SNAPSHOT_MAX_TRANSFERS,
  concentrationSummary,
  explorerHoldersUrl,
  firstSource,
  rowsFromGoPlus,
} from "@/lib/holder-snapshot/fallback";

describe("top holders: which source (task 8)", () => {
  it("uses the snapshot for small tokens and GoPlus for big or known-big ones", () => {
    expect(firstSource({ holderCount: 5_000, knownTooBig: false, snapshotAvailable: true })).toBe("snapshot");
    expect(firstSource({ holderCount: null, knownTooBig: false, snapshotAvailable: true })).toBe("snapshot");
    expect(firstSource({ holderCount: SNAPSHOT_MAX_TRANSFERS + 1, knownTooBig: false, snapshotAvailable: true })).toBe(
      "goplus",
    );
    expect(firstSource({ holderCount: 10, knownTooBig: true, snapshotAvailable: true })).toBe("goplus");
    expect(firstSource({ holderCount: 10, knownTooBig: false, snapshotAvailable: false })).toBe("goplus");
  });

  it("falls back to GoPlus after a snapshot that can't finish, then to the explorer", () => {
    for (const e of ["too-many", "budget", "unavailable", "busy", "error"]) expect(FALLBACK_ERRORS.has(e)).toBe(true);
    expect(FALLBACK_ERRORS.has("not-token")).toBe(false);
    expect(explorerHoldersUrl("https://bscscan.com/", TOKEN)).toBe(`https://bscscan.com/token/${TOKEN}#balances`);
  });
});

describe("top holders from GoPlus, read on-chain (task 8)", () => {
  const rows = rowsFromGoPlus({
    leads: [
      { address: A, percent: 0.2, isContract: false, isLocked: false, tag: null },
      { address: B, percent: 0.3, isContract: true, isLocked: false, tag: "Pancake" },
      { address: C, percent: 0.05, isContract: true, isLocked: true, tag: "UNCX" },
      { address: D, percent: 0.01, isContract: false, isLocked: false, tag: null },
    ],
    balances: [100n, 400n, null, 0n],
    supply: 1_000n,
    types: ["wallet", "contract", null, "wallet"],
    labels: new Map([[B, { label: "pool" as const, name: "PancakeSwap v2" }]]),
    owner: A,
    creator: null,
  });

  it("orders by the on-chain balance, keeps GoPlus's figure only when the read failed, drops empty addresses", () => {
    expect(rows.map((r) => [r.address, r.share, r.checked])).toEqual([
      [B, 0.4, true],
      [A, 0.1, true],
      [C, 0.05, false],
    ]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });
  it("labels: CRYPY's first, then GoPlus's lock flag; owner and creator roles", () => {
    expect(rows[0]).toMatchObject({ label: "pool", labelName: "PancakeSwap v2" });
    expect(rows[2]).toMatchObject({ label: "locker", labelName: "UNCX", type: "contract" });
    expect(rows[1]).toMatchObject({ role: "owner", label: null });
  });
  it("concentration: all of the top, and without pools, burn and lockers", () => {
    expect(concentrationSummary(rows)).toEqual({ gross: 0.55, net: 0.1, skipped: 2 });
    expect(
      concentrationSummary([
        { label: null, share: 0.3 },
        { label: "burn", share: 0.2 },
        { label: null, share: null },
      ]),
    ).toEqual({ gross: null, net: null, skipped: 1 });
  });
});

describe("top holders: no daily snapshot is used on the fallback (task 8)", () => {
  beforeEach(() => {
    state.tooBig = false;
    state.taken = 0;
    state.started = 0;
  });
  const post = (url: string, body: unknown) =>
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });

  it("a token known to be too big is refused before anything is counted", async () => {
    const { POST } = await import("@/app/api/v1/holder-snapshots/route");
    state.tooBig = true;
    const json = await (await POST(post("/api/v1/holder-snapshots", { chain: "bsc", token: TOKEN }))).json();
    expect(json.data).toEqual({ refused: "too-many", mode: "big" });
    expect(state.taken).toBe(0);
    expect(state.started).toBe(0);
  });

  it("a small token still starts a counted snapshot", async () => {
    const { POST } = await import("@/app/api/v1/holder-snapshots/route");
    const json = await (await POST(post("/api/v1/holder-snapshots", { chain: "bsc", token: TOKEN }))).json();
    expect(json.data).toEqual({ id: "job-1", shared: false });
    expect(state.taken).toBe(1);
  });

  it("GoPlus's list comes back read on-chain, without touching the daily count", async () => {
    const { POST } = await import("@/app/api/v1/token-holders/route");
    const json = await (await POST(post("/api/v1/token-holders", { chain: "bsc", token: TOKEN }))).json();
    expect(json.data.status).toBe("ok");
    expect(json.data.source).toBe("goplus");
    expect(json.data.holderCount).toBe(2_000_000);
    expect(json.data.rows.map((r: { address: string }) => r.address)).toEqual([B, A, C]);
    expect(state.taken).toBe(0);
  });
});
