import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.PGLITE_DIR = "memory";

import type { StatementView } from "@/lib/statement/view";
import { KEEP_MS, type JobControl, type JobOutcome, MAX_QUEUED, StatementJobs } from "@/server/wallet-statement/jobs";

const view = (rows = 0) => ({ view: { rows: Array(rows).fill({}) } as unknown as StatementView });
const settle = () => new Promise((r) => setTimeout(r, 0));

function held() {
  let finish!: (o: JobOutcome) => void;
  let control!: JobControl;
  const work = (c: JobControl) => {
    control = c;
    return new Promise<JobOutcome>((r) => (finish = r));
  };
  return { work, done: (o: JobOutcome) => finish(o), control: () => control };
}

describe("wallet statement jobs", () => {
  it("runs two at once, the rest in line, one per person", async () => {
    const jobs = new StatementJobs();
    const back = vi.fn(async () => {});
    const a = held();
    const first = jobs.start("a", a.work, back);
    jobs.start("b", held().work, back);
    const third = jobs.start("c", held().work, back);
    expect(jobs.activeOf("a")).toBe(first);
    expect(jobs.activeOf("nobody")).toBeNull();
    expect(jobs.answer(third)).toMatchObject({ status: "queued", position: 1 });
    a.control().step("fees", 12);
    expect(jobs.answer(first)).toMatchObject({ status: "running", step: "fees", found: 12 });
    a.done(view());
    await settle();
    expect(jobs.answer(first)?.status).toBe("done");
    expect(jobs.answer(third)?.status).toBe("running");
    expect(jobs.activeOf("a")).toBeNull();
    expect(back).not.toHaveBeenCalled();
  });

  it("gives the day's use back when nothing was made, once", async () => {
    const jobs = new StatementJobs();
    const back = vi.fn(async () => {});
    const failed = jobs.start("a", async () => ({ problem: "too-large", transactions: 5 }), back);
    const crashed = jobs.start("b", async () => Promise.reject(new Error("x")), back);
    await settle();
    expect(jobs.answer(failed)).toMatchObject({ status: "failed", problem: "too-large", transactions: 5 });
    expect(jobs.answer(crashed)).toMatchObject({ status: "failed", problem: "error" });
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("cancels: the read is told to stop, the place is freed only when it has, and the result is never shown", async () => {
    const jobs = new StatementJobs();
    const back = vi.fn(async () => {});
    const a = held();
    const id = jobs.start("a", a.work, back);
    jobs.start("b", held().work, back);
    const waiting = jobs.start("c", held().work, back);
    expect(jobs.cancel(id)).toBe(true);
    // Asking again while it stops must not give the day's use back twice.
    expect(jobs.cancel(id)).toBe(false);
    expect(a.control().signal.aborted).toBe(true);
    expect(jobs.answer(waiting)?.status).toBe("queued");
    a.done(view());
    await settle();
    expect(jobs.answer(id)).toMatchObject({ status: "cancelled", view: null });
    expect(jobs.answer(waiting)?.status).toBe("running");
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("says when the line is full and forgets statements after 24 hours", async () => {
    let now = 0;
    const jobs = new StatementJobs(() => now);
    const back = async () => {};
    const done = jobs.start("x", async () => view(3), back);
    await settle();
    for (let i = 0; i < 2 + MAX_QUEUED; i++) {
      expect(jobs.full()).toBe(false);
      jobs.start(`p${i}`, held().work, back);
    }
    expect(jobs.full()).toBe(true);
    now = KEEP_MS;
    expect(jobs.answer(done)?.status).toBe("done");
    now = KEEP_MS + 1;
    expect(jobs.answer(done)).toBeNull();
    expect(jobs.answer("f".repeat(32))).toBeNull();
  });
});

describe("single statements and the pause switch", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses one credit, opens 24 hours for that statement only, and never goes below zero", async () => {
    const { getDb } = await import("@/server/db/client");
    const { users } = await import("@/server/db/schema");
    const s = await import("@/server/plans/statements");
    const db = await getDb();
    const [user] = await db
      .insert(users)
      .values({ address: `0x${"c".repeat(40)}`, statementCredits: 1 } as typeof users.$inferInsert)
      .returning({ id: users.id });
    const now = new Date("2026-12-10T00:00:00Z");
    const ask = { chain: "bsc", wallet: `0x${"A".repeat(40)}`, token: null, from: "2026-11-01", to: "2026-11-30" };
    const key = s.statementKey(ask);
    expect(key).toBe(s.statementKey({ ...ask, wallet: ask.wallet.toLowerCase() }));
    expect(key).not.toContain("aaaa");
    expect(await s.hasStatementPass(user!.id, key, { now })).toBe(false);
    expect(await s.useStatementCredit(user!.id, key, { now })).toBe(true);
    expect(await s.statementCredits(user!.id)).toBe(0);
    expect(await s.hasStatementPass(user!.id, key, { now })).toBe(true);
    const other = s.statementKey({ ...ask, to: "2026-11-29" });
    expect(await s.hasStatementPass(user!.id, other, { now })).toBe(false);
    expect(await s.useStatementCredit(user!.id, other, { now })).toBe(false);
    expect(await s.statementCredits(user!.id)).toBe(0);
    const later = new Date(now.getTime() + 24 * 3_600_000 + 1);
    expect(await s.hasStatementPass(user!.id, key, { now: later })).toBe(false);
  });

  it("is open until paused, and opens again", async () => {
    const { setSwitch, switchOn } = await import("@/server/switches");
    expect(await switchOn("wallet-statement", { now: 0 })).toBe(true);
    await setSwitch("wallet-statement", false, { now: 1 });
    expect(await switchOn("wallet-statement", { now: 2 })).toBe(false);
    expect(await switchOn("wallet-statement", { now: 60_000 })).toBe(false);
    await setSwitch("wallet-statement", true, { now: 60_001 });
    expect(await switchOn("wallet-statement", { now: 120_000 })).toBe(true);
  });
});
