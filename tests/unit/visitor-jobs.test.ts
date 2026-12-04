import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Approval history and Holder Snapshot are started by a person, so they run as visitor work: inside
 * `runInBackground` they could use only the background share of the day's Alchemy allowance, which the server's own
 * jobs use up (2026-12-04: every network "paused", every snapshot refused "budget"). A history that read nothing is
 * refunded and never shared.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("@/server/outcomes/record", () => ({
  recordOutcome: () => {},
  observe: (_t: string, f: () => unknown) => f(),
}));
vi.mock("@/server/saved/store", () => ({ saveResults: async () => {} }));

/** Whether each budget check ran as background work. */
const checks: boolean[] = [];
let exhausted = true;
vi.mock("@/server/chains/evm/providers", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/chains/evm/providers")>();
  const { isBackground } = await import("@/server/background");
  return {
    ...real,
    alchemyProvider: () => ({ name: "alchemy-test", kind: "alchemy", url: "http://127.0.0.1:9/never" }),
    budgetExhausted: () => {
      checks.push(isBackground());
      return exhausted;
    },
  };
});

const { getChain } = await import("@/config/chains");
const history = await import("@/server/approval-history/service");
const snapshot = await import("@/server/holder-snapshot/service");
const { nothingRead } = await import("@/lib/approvals/history-state");

const OWNER = "0x" + "a".repeat(40);
const SUBJECT = "visitor-1";

async function finished(id: string) {
  await vi.waitFor(() => expect(history.historyFor(id, SUBJECT)?.status).toBe("done"), { timeout: 5_000 });
  return history.historyFor(id, SUBJECT)!;
}

afterEach(() => {
  history.resetHistories();
  checks.length = 0;
  exhausted = true;
});

describe("visitor work", () => {
  it("approval history reads only the networks asked for, as visitor work", async () => {
    const chains = [getChain("ethereum")!, getChain("bsc")!];
    const id = history.startHistory(SUBJECT, OWNER, chains, true);
    const job = await finished(id);
    expect(job.chains.map((c) => c.chain)).toEqual(["ethereum", "bsc"]);
    expect(job.chains.map((c) => c.state)).toEqual(["budget", "budget"]);
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.every((background) => !background)).toBe(true);
  });

  it("Holder Snapshot's availability check uses the visitor budget", () => {
    exhausted = false;
    expect(snapshot.snapshotAvailability(getChain("ethereum")!)).toBe("ok");
    expect(checks).toEqual([false]);
  });
});

describe("a history that read nothing", () => {
  it("is refunded once and never shared, so reading again really reads again", async () => {
    const chains = [getChain("ethereum")!];
    const id = history.startHistory(SUBJECT, OWNER, chains, true);
    const job = await finished(id);
    expect(nothingRead(job.chains)).toBe(true);
    expect(history.existingHistory(OWNER, ["ethereum"])).toBeNull();
    expect(history.claimHistoryRefund(job, SUBJECT)).toBe(true);
    expect(history.claimHistoryRefund(job, SUBJECT)).toBe(false);
  });

  it("a history that read something is shared for 10 minutes", async () => {
    const id = history.startHistory(SUBJECT, OWNER, [getChain("ethereum")!], true);
    const job = await finished(id);
    job.chains[0]!.state = "ok";
    expect(history.existingHistory(OWNER, ["ethereum"])).toBe(id);
    expect(history.claimHistoryRefund(job, SUBJECT)).toBe(false);
  });

  it("nothingRead: only when no network was read", () => {
    expect(nothingRead([])).toBe(false);
    expect(nothingRead([{ state: "failed" }, { state: "budget" }, { state: "unavailable" }])).toBe(true);
    expect(nothingRead([{ state: "failed" }, { state: "partial" }])).toBe(false);
    expect(nothingRead([{ state: "running" }])).toBe(false);
  });
});
