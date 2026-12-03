/** Bulk scan Pro (X-28): saved lists, scheduled re-scans, what changed, alerts. */
import { afterAll, describe, expect, it } from "vitest";
import {
  compareSnapshots,
  DAILY_MAX_WALLETS,
  MAX_LISTS,
  newListInput,
  nextRunAt,
  type Snapshot,
  scheduleAllowed,
  snapshotChain,
} from "@/lib/scan-lists/rules";

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const { scanLists, scanResults, usageEvents, users } = await import("@/server/db/schema");
const svc = await import("@/server/scan-lists/service");
const { eq } = await import("drizzle-orm");

const DAY = 86_400_000;
const addr = (i: number) => `0x${(i + 1).toString(16).padStart(40, "0")}`;
const T1 = "0x55d398326f99059ff775485246999027b3197955";

describe("saved list rules", () => {
  it("schedules: weekly at any size, daily up to 2,000 wallets", () => {
    const from = new Date("2026-12-03T10:00:00Z");
    expect(nextRunAt("daily", from)?.toISOString()).toBe("2026-12-04T10:00:00.000Z");
    expect(nextRunAt("weekly", from)?.toISOString()).toBe("2026-12-10T10:00:00.000Z");
    expect(nextRunAt("off", from)).toBeNull();
    expect(scheduleAllowed("weekly", 10_000)).toBe(true);
    expect(scheduleAllowed("daily", DAILY_MAX_WALLETS)).toBe(true);
    expect(scheduleAllowed("daily", DAILY_MAX_WALLETS + 1)).toBe(false);
  });

  it("cleans names and refuses bad input", () => {
    const ok = newListInput.parse({ name: "  Team <b>wallets</b>\n", addresses: [addr(0)], chains: ["bsc"] });
    expect(ok).toMatchObject({ name: "Team bwallets/b", schedule: "off", alerts: false, tokens: {} });
    expect(newListInput.safeParse({ name: "x", addresses: ["0x12"], chains: ["bsc"] }).success).toBe(false);
    expect(newListInput.safeParse({ name: "   ", addresses: [addr(0)], chains: ["bsc"] }).success).toBe(false);
    expect(
      newListInput.safeParse({ name: "x", addresses: [addr(0)], chains: ["bsc"], tokens: { bsc: Array(6).fill(T1) } })
        .success,
    ).toBe(false);
  });

  it("keeps only wallets with something (or an unread cell); lists unread ones", () => {
    const index = new Map([0, 1, 2, 3].map((i) => [addr(i), i]));
    const chain = snapshotChain(
      index,
      [
        { address: addr(0), native: "0", tokens: ["0"] },
        { address: addr(1), native: "5", tokens: ["0"] },
        { address: addr(2).toUpperCase().replace("0X", "0x"), native: "0", tokens: [null] },
      ],
      [T1.toUpperCase().replace("0X", "0x")],
      "100",
      { native: 600 },
    );
    expect(chain).toEqual({
      block: "100",
      tokens: [T1],
      prices: { native: 600 },
      rows: { "1": ["5", "0"], "2": ["0", null] },
      unread: [3],
    });
  });

  it("compares two scans: changes, up/down, funded/emptied, and what couldn't be compared", () => {
    const before: Snapshot = {
      wallets: 4,
      chains: {
        bsc: { block: "1", tokens: [T1], prices: null, rows: { "0": ["10", "0"], "1": ["0", "7"] }, unread: [3] },
      },
    };
    const after: Snapshot = {
      wallets: 4,
      chains: {
        bsc: { block: "2", tokens: [T1], prices: null, rows: { "0": ["4", "0"], "2": ["1", "0"] }, unread: [] },
      },
    };
    const { changes, summary } = compareSnapshots(before, after);
    expect(changes).toEqual([
      { index: 0, chain: "bsc", asset: "native", before: "10", after: "4" },
      { index: 1, chain: "bsc", asset: T1, before: "7", after: "0" },
      { index: 2, chain: "bsc", asset: "native", before: "0", after: "1" },
    ]);
    expect(summary).toEqual({ wallets: 3, up: 1, down: 2, emptied: 1, funded: 1, unknown: 1 });
    expect(compareSnapshots(after, after).summary.wallets).toBe(0);
  });
});

describe("saved lists on the account", () => {
  afterAll(() => resetDb());
  const now = new Date("2026-12-03T10:00:00Z");

  async function person(pro: boolean, chat: string | null = null) {
    const db = await getDb();
    const [user] = await db
      .insert(users)
      .values({
        plan: pro ? "pro" : "free",
        planUntil: pro ? new Date(now.getTime() + 365 * DAY) : null,
        telegramChatId: chat,
      })
      .returning();
    return { db, userId: user!.id };
  }

  it("saving needs Pro, cleans the list, and stops at 20 lists", async () => {
    const free = await person(false);
    const input = newListInput.parse({ name: "A", addresses: [addr(0)], chains: ["bsc"] });
    expect(await svc.createList(free.userId, input, { db: free.db, now })).toEqual({ ok: false, reason: "not-pro" });
    const { db, userId } = await person(true);
    const made = await svc.createList(
      userId,
      newListInput.parse({
        name: "A",
        addresses: [addr(0), addr(0).toUpperCase().replace("0X", "0x"), addr(1)],
        chains: ["bsc", "bsc"],
        tokens: { bsc: [T1] },
      }),
      { db, now },
    );
    if (!made.ok) throw new Error(made.reason);
    expect(made.list).toMatchObject({ wallets: 2, chains: ["bsc"], tokens: { bsc: [T1] }, schedule: "off" });
    // The first scan is due at once, so later ones have something to compare with.
    expect(made.list.nextRunAt).toBe(now.toISOString());
    expect(await svc.createList(userId, { ...input, chains: ["nope"] }, { db, now })).toEqual({
      ok: false,
      reason: "chain",
    });
    const big = newListInput.parse({
      name: "B",
      addresses: Array.from({ length: DAILY_MAX_WALLETS + 1 }, (_, i) => addr(i)),
      chains: ["bsc"],
      schedule: "daily",
    });
    expect(await svc.createList(userId, big, { db, now })).toEqual({ ok: false, reason: "schedule" });
    for (let i = 1; i < MAX_LISTS; i++) expect((await svc.createList(userId, input, { db, now })).ok).toBe(true);
    expect(await svc.createList(userId, input, { db, now })).toEqual({ ok: false, reason: "too-many" });
    // Other people can't see, change or delete it.
    const other = await person(true);
    expect(await svc.listFor(other.userId, made.list.id, { db })).toBeNull();
    expect(await svc.updateList(other.userId, made.list.id, { name: "x" }, { db, now })).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(await svc.deleteList(other.userId, made.list.id, { db })).toBe(false);
    expect((await svc.listFor(userId, made.list.id, { db }))?.addresses).toEqual([
      "0x0000000000000000000000000000000000000001",
      "0x0000000000000000000000000000000000000002",
    ]);
  });

  it("runs due lists, keeps 5 results, compares, alerts on changes, and waits while Pro has ended", async () => {
    const { db, userId } = await person(true, "chat-1");
    const made = await svc.createList(
      userId,
      newListInput.parse({
        name: "Team & 1",
        addresses: [addr(0), addr(1)],
        chains: ["bsc"],
        schedule: "weekly",
        alerts: true,
      }),
      { db, now },
    );
    if (!made.ok) throw new Error(made.reason);
    const id = made.list.id;
    let balance = 10;
    const scanned: string[] = [];
    const scanner: import("@/server/scan-lists/service").Scanner = async (owner, request) => {
      scanned.push(owner);
      return {
        complete: true,
        chains: {
          bsc: {
            block: "100",
            tokens: [],
            prices: { native: 600 },
            rows: request.addresses.map((address, i) => ({
              address,
              native: i === 0 ? String(balance) : "0",
              tokens: [],
            })),
          },
        },
      };
    };
    const sent: string[] = [];
    const send = async (_chat: string, html: string) => void sent.push(html);
    // Only this person's lists are due in this test database's future; run until this list ran.
    let t = now.getTime();
    const run = async () => {
      for (let n = 0; n < 40; n++) {
        const r = await svc.runDueList({ db, now: () => new Date(t), scanner, send });
        if (r.ran === id) return r;
        if (r.ran === null) break;
      }
      return { ran: null, changes: 0 };
    };
    expect((await run()).ran).toBe(id);
    expect(scanned.at(-1)).toBe(`list:${id}`);
    let list = await svc.listFor(userId, id, { db });
    expect(list?.nextRunAt).toBe(new Date(t + 7 * DAY).toISOString());
    expect(list?.last?.changes).toBeNull();
    expect(sent).toEqual([]);
    // Not due again before a week.
    t += DAY;
    expect((await svc.runDueList({ db, now: () => new Date(t), scanner, send })).ran).not.toBe(id);
    // "Scan now": once every 10 minutes, then a change is found and sent.
    expect(await svc.requestRun(userId, id, { db, now: new Date(t) })).toEqual({ ok: true });
    balance = 3;
    expect(await run()).toEqual({ ran: id, changes: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Saved list: Team &amp; 1");
    expect(sent[0]).toContain("1 wallet changed · 1 down");
    expect(await svc.requestRun(userId, id, { db, now: new Date(t + 60_000) })).toEqual({
      ok: false,
      reason: "too-soon",
    });
    const results = await svc.resultsFor(userId, id, { db });
    expect(results?.map((r) => r.trigger)).toEqual(["manual", "manual"]);
    const latest = await svc.resultFor(userId, id, results![0]!.id, { db });
    expect(latest?.changes?.changes).toEqual([{ index: 0, chain: "bsc", asset: "native", before: "10", after: "3" }]);
    // Five kept.
    for (let i = 0; i < 6; i++) {
      t += 7 * DAY + 1;
      expect((await run()).ran).toBe(id);
    }
    expect(await db.select().from(scanResults).where(eq(scanResults.listId, id))).toHaveLength(5);
    expect((await svc.resultsFor(userId, id, { db }))?.[0]?.trigger).toBe("scheduled");
    // Pro ended: the list stays saved and isn't scanned.
    await db
      .update(users)
      .set({ planUntil: new Date(t) })
      .where(eq(users.id, userId));
    t += 7 * DAY + 1;
    expect((await run()).ran).toBeNull();
    expect(await svc.listFor(userId, id, { db })).not.toBeNull();
    expect(await svc.requestRun(userId, id, { db, now: new Date(t) })).toEqual({ ok: false, reason: "not-pro" });
    // Each scan is on Plan and usage.
    const events = await db.select().from(usageEvents).where(eq(usageEvents.userId, userId));
    expect(events.filter((e) => e.kind === "saved-scan").length).toBeGreaterThanOrEqual(7);
    list = await svc.listFor(userId, id, { db });
    expect(list?.running).toBe(false);
  });

  it("a full scan line leaves the list due; a crash releases it", async () => {
    const { db, userId } = await person(true);
    const made = await svc.createList(
      userId,
      newListInput.parse({ name: "C", addresses: [addr(5)], chains: ["bsc"] }),
      {
        db,
        now,
      },
    );
    if (!made.ok) throw new Error(made.reason);
    const later = new Date(now.getTime() + 1_000);
    // Other due lists from earlier tests go first; drain them with a busy scanner.
    for (let i = 0; i < 40; i++) await svc.runDueList({ db, now: () => later, scanner: async () => "busy" });
    const [row] = await db.select().from(scanLists).where(eq(scanLists.id, made.list.id));
    expect(row?.runningSince).toBeNull();
    expect(row?.nextRunAt?.getTime()).toBe(now.getTime());
    await expect(
      svc.runDueList({
        db,
        now: () => later,
        scanner: async () => {
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow();
    const [after] = await db.select().from(scanLists).where(eq(scanLists.runningSince, later));
    expect(after).toBeUndefined();
  });

  it("a worker service that starts again releases lists the previous one was scanning", async () => {
    const { db, userId } = await person(true);
    const made = await svc.createList(
      userId,
      newListInput.parse({ name: "R", addresses: [addr(9)], chains: ["bsc"] }),
      {
        db,
        now,
      },
    );
    if (!made.ok) throw new Error(made.reason);
    await db.update(scanLists).set({ runningSince: now }).where(eq(scanLists.id, made.list.id));
    expect(await svc.releaseRunningLists({ db })).toBeGreaterThanOrEqual(1);
    const [row] = await db.select().from(scanLists).where(eq(scanLists.id, made.list.id));
    expect(row?.runningSince).toBeNull();
  });

  it("the alert message names the list and links to it on the public site only", () => {
    const summary = { wallets: 2, up: 1, down: 1, emptied: 1, funded: 0, unknown: 0 };
    expect(svc.changesMessage("A & B", "id-1", summary, new URL("https://crypy.org"))).toBe(
      "<b>Saved list: A &amp; B</b>\n2 wallets changed · 1 balance up · 1 down · 1 emptied.\nhttps://crypy.org/en/account/lists/id-1",
    );
    expect(svc.changesMessage("A", "id-1", summary, new URL("http://localhost:3000"))).not.toContain("http");
  });
});
