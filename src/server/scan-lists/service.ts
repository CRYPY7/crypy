import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, lt, or, sql } from "drizzle-orm";
import { getChain } from "@/config/chains";
import { siteUrl } from "@/config/env";
import { escapeHtml, isPublicSite } from "@/lib/alerts/format";
import { tierOf } from "@/lib/plans/plans";
import {
  type ChangeSummary,
  cleanAddresses,
  compareSnapshots,
  KEEP_RESULTS,
  type ListUpdate,
  MAX_LISTS,
  type NewListInput,
  nextRunAt,
  RUN_NOW_GAP_MS,
  type Schedule,
  scheduleAllowed,
  type Snapshot,
  type SnapshotChain,
  snapshotChain,
} from "@/lib/scan-lists/rules";
import { scanManager } from "@/server/batch-scan/service";
import { type Db, getDb } from "@/server/db/client";
import { type ListAsset, scanLists, scanResults, users } from "@/server/db/schema";
import { recordUsage } from "@/server/plans/usage";
import { redactKeys } from "@/server/redact";
import { sendTelegramMessage, telegramConfigured } from "@/server/telegram/api";

/** A scan that started this long ago and never finished (a restart) may run again. */
const STALE_MS = 3 * 60 * 60_000;
/** Longest wait for one list's scan. */
const SCAN_WAIT_MS = 2 * 60 * 60_000;

export interface ListView {
  id: string;
  name: string;
  wallets: number;
  chains: string[];
  tokens: Record<string, string[]>;
  assets: ListAsset[];
  schedule: Schedule;
  alerts: boolean;
  nextRunAt: string | null;
  running: boolean;
  lastRunAt: string | null;
  createdAt: string;
  /** The newest result's summary (null before the first scan or for the first one). */
  last: { id: string; finishedAt: string; complete: boolean; changes: ChangeSummary | null } | null;
}

type ListRow = typeof scanLists.$inferSelect;

function viewOf(row: ListRow, last: ListView["last"], now: Date): ListView {
  return {
    id: row.id,
    name: row.name,
    wallets: row.wallets,
    chains: row.chains,
    tokens: row.tokens,
    assets: row.assets,
    schedule: row.schedule as Schedule,
    alerts: row.alerts,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
    running: !!row.runningSince && now.getTime() - row.runningSince.getTime() < STALE_MS,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    last,
  };
}

async function isPro(db: Db, userId: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ plan: users.plan, planUntil: users.planUntil })
    .from(users)
    .where(eq(users.id, userId));
  return tierOf(row ?? null, now) === "pro";
}

async function lastResults(db: Db, ids: string[]): Promise<Map<string, ListView["last"]>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([scanResults.listId], {
      id: scanResults.id,
      listId: scanResults.listId,
      finishedAt: scanResults.finishedAt,
      complete: scanResults.complete,
      changes: scanResults.changes,
    })
    .from(scanResults)
    .where(inArray(scanResults.listId, ids))
    .orderBy(scanResults.listId, desc(scanResults.finishedAt));
  return new Map(
    rows.map((r) => [
      r.listId,
      {
        id: r.id,
        finishedAt: r.finishedAt.toISOString(),
        complete: r.complete,
        changes: ((r.changes as { summary?: ChangeSummary } | null)?.summary ?? null) as ChangeSummary | null,
      },
    ]),
  );
}

/** A person's saved lists, newest first (addresses are not included: see `listFor`). */
export async function listsFor(userId: string, options: { db?: Db; now?: Date } = {}): Promise<ListView[]> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const rows = await db.select().from(scanLists).where(eq(scanLists.userId, userId)).orderBy(desc(scanLists.createdAt));
  const last = await lastResults(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => viewOf(r, last.get(r.id) ?? null, now));
}

export type ListError = "not-pro" | "too-many" | "chain" | "schedule" | "not-found" | "too-soon" | "running";

/** Saves a new list (Pro only). Chains must be live EVM chains with token balances. */
export async function createList(
  userId: string,
  input: NewListInput,
  options: { db?: Db; now?: Date } = {},
): Promise<{ ok: true; list: ListView } | { ok: false; reason: ListError }> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  if (!(await isPro(db, userId, now))) return { ok: false, reason: "not-pro" };
  const chains = [...new Set(input.chains)];
  for (const key of chains) {
    const chain = getChain(key);
    if (!chain || chain.family !== "evm" || chain.status !== "live" || !chain.capabilities.tokenBalances)
      return { ok: false, reason: "chain" };
  }
  const addresses = cleanAddresses(input.addresses);
  if (!scheduleAllowed(input.schedule, addresses.length)) return { ok: false, reason: "schedule" };
  const tokens = Object.fromEntries(
    chains.map((c) => [c, [...new Set((input.tokens[c] ?? []).map((t) => t.toLowerCase()))]]),
  );
  return db.transaction(async (tx) => {
    // Lock the person's row so two saves at once can't both pass the count.
    await tx.execute(sql`select id from users where id = ${userId} for update`);
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(scanLists)
      .where(eq(scanLists.userId, userId));
    if ((count?.n ?? 0) >= MAX_LISTS) return { ok: false as const, reason: "too-many" as const };
    const [row] = await tx
      .insert(scanLists)
      .values({
        userId,
        name: input.name,
        addresses,
        wallets: addresses.length,
        chains,
        tokens,
        // Only tokens on the list's chains, and only their contracts on those chains.
        assets: input.assets
          .map((a) => ({
            ...a,
            chains: Object.fromEntries(
              Object.entries(a.chains).filter(([c, d]) => chains.includes(c) && tokens[c]?.includes(d.address)),
            ),
          }))
          .filter((a) => Object.keys(a.chains).length > 0),
        schedule: input.schedule,
        alerts: input.alerts,
        // The first scan runs soon after saving, so there's something to compare with.
        nextRunAt: now,
        createdAt: now,
      })
      .returning();
    return { ok: true as const, list: viewOf(row!, null, now) };
  });
}

async function ownRow(db: Db, userId: string, id: string): Promise<ListRow | null> {
  const [row] = await db
    .select()
    .from(scanLists)
    .where(and(eq(scanLists.id, id), eq(scanLists.userId, userId)));
  return row ?? null;
}

/** One list with its addresses (for the page and for loading it into the scanner). */
export async function listFor(userId: string, id: string, options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const row = await ownRow(db, userId, id);
  if (!row) return null;
  const last = await lastResults(db, [row.id]);
  return { ...viewOf(row, last.get(row.id) ?? null, options.now ?? new Date()), addresses: row.addresses };
}

/** Rename, change the schedule or alerts. A new schedule counts from now. */
export async function updateList(
  userId: string,
  id: string,
  change: ListUpdate,
  options: { db?: Db; now?: Date } = {},
): Promise<{ ok: true; list: ListView } | { ok: false; reason: ListError }> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const row = await ownRow(db, userId, id);
  if (!row) return { ok: false, reason: "not-found" };
  if (change.schedule && !scheduleAllowed(change.schedule, row.wallets)) return { ok: false, reason: "schedule" };
  const set: Partial<ListRow> = {};
  if (change.name !== undefined) set.name = change.name;
  if (change.alerts !== undefined) set.alerts = change.alerts;
  if (change.schedule !== undefined && change.schedule !== row.schedule) {
    set.schedule = change.schedule;
    // Keep a pending "Scan now"; otherwise the new schedule starts from now.
    const pendingNow = row.nextRunAt && row.nextRunAt <= now;
    if (!pendingNow) set.nextRunAt = nextRunAt(change.schedule, now);
  }
  const [next] = await db.update(scanLists).set(set).where(eq(scanLists.id, id)).returning();
  const last = await lastResults(db, [id]);
  return { ok: true, list: viewOf(next!, last.get(id) ?? null, now) };
}

export async function deleteList(userId: string, id: string, options: { db?: Db } = {}): Promise<boolean> {
  const db = options.db ?? (await getDb());
  const rows = await db
    .delete(scanLists)
    .where(and(eq(scanLists.id, id), eq(scanLists.userId, userId)))
    .returning({ id: scanLists.id });
  return rows.length > 0;
}

/** "Scan now": due at once (Pro only; at most every 10 minutes; not while it runs). */
export async function requestRun(
  userId: string,
  id: string,
  options: { db?: Db; now?: Date } = {},
): Promise<{ ok: true } | { ok: false; reason: ListError }> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  if (!(await isPro(db, userId, now))) return { ok: false, reason: "not-pro" };
  const row = await ownRow(db, userId, id);
  if (!row) return { ok: false, reason: "not-found" };
  if (row.runningSince && now.getTime() - row.runningSince.getTime() < STALE_MS)
    return { ok: false, reason: "running" };
  if (row.lastRunAt && now.getTime() - row.lastRunAt.getTime() < RUN_NOW_GAP_MS)
    return { ok: false, reason: "too-soon" };
  await db.update(scanLists).set({ nextRunAt: now }).where(eq(scanLists.id, id));
  return { ok: true };
}

/** The results kept for a list (newest first), without their snapshots. */
export async function resultsFor(userId: string, id: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const row = await ownRow(db, userId, id);
  if (!row) return null;
  const rows = await db
    .select({
      id: scanResults.id,
      trigger: scanResults.trigger,
      complete: scanResults.complete,
      changes: scanResults.changes,
      startedAt: scanResults.startedAt,
      finishedAt: scanResults.finishedAt,
    })
    .from(scanResults)
    .where(eq(scanResults.listId, id))
    .orderBy(desc(scanResults.finishedAt));
  return rows.map((r) => ({
    id: r.id,
    trigger: r.trigger,
    complete: r.complete,
    summary: ((r.changes as { summary?: ChangeSummary } | null)?.summary ?? null) as ChangeSummary | null,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt.toISOString(),
  }));
}

/** One result with its snapshot and changes. */
export async function resultFor(userId: string, id: string, resultId: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const row = await ownRow(db, userId, id);
  if (!row) return null;
  const [result] = await db
    .select()
    .from(scanResults)
    .where(and(eq(scanResults.id, resultId), eq(scanResults.listId, id)));
  if (!result) return null;
  return {
    id: result.id,
    trigger: result.trigger,
    complete: result.complete,
    snapshot: result.snapshot as Snapshot,
    changes: result.changes as {
      summary: ChangeSummary;
      changes: ReturnType<typeof compareSnapshots>["changes"];
    } | null,
    startedAt: result.startedAt.toISOString(),
    finishedAt: result.finishedAt.toISOString(),
  };
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Running lists (worker job "scan-lists")                                                                        */

export interface ScanOutcome {
  complete: boolean;
  chains: Record<
    string,
    {
      block: string | null;
      tokens: string[];
      prices: Record<string, number> | null;
      rows: { address: string; native: string | null; tokens: (string | null)[] }[];
    }
  >;
}

export type Scanner = (
  owner: string,
  request: { chains: string[]; addresses: string[]; tokens: Record<string, string[]> },
) => Promise<ScanOutcome | "busy">;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The website's scan engine (server/batch-scan): one job, followed until it ends; its rows collected in steps. */
export const engineScanner: Scanner = async (owner, request) => {
  const manager = scanManager();
  const created = manager.create(owner, request);
  if (created.refused) {
    if (created.refused === "active") {
      // A scan of this list is already running (a restart in between): follow it.
      return follow(created.jobId);
    }
    return "busy";
  }
  return follow(created.jobId);

  async function follow(id: string): Promise<ScanOutcome | "busy"> {
    const end = Date.now() + SCAN_WAIT_MS;
    for (;;) {
      const view = manager.view(id, Number.MAX_SAFE_INTEGER);
      if (!view) return "busy";
      if (view.status === "done") break;
      if (view.status === "cancelled") return "busy";
      if (Date.now() > end) {
        manager.control(id, "cancel");
        return "busy";
      }
      await sleep(2_000);
    }
    const out: ScanOutcome = { complete: true, chains: {} };
    let since = 0;
    for (;;) {
      const view = manager.view(id, since);
      if (!view) break;
      for (const [chain, state] of Object.entries(view.chains)) {
        out.chains[chain] ??= { block: null, tokens: state.tokens, prices: state.prices, rows: [] };
      }
      for (const r of view.rows) {
        const chain = (out.chains[r.chain] ??= { block: null, tokens: [], prices: null, rows: [] });
        chain.block ??= r.block;
        chain.rows.push(r.row);
      }
      since = view.seq;
      if (!view.more) break;
    }
    for (const chain of Object.values(out.chains)) {
      // The newest reading of each address wins (corrections come later in order).
      const latest = new Map<string, (typeof chain.rows)[number]>();
      for (const row of chain.rows) latest.set(row.address.toLowerCase(), row);
      chain.rows = [...latest.values()];
      if (chain.rows.length < request.addresses.length || chain.rows.some((r) => r.native === null))
        out.complete = false;
    }
    return out;
  }
};

/**
 * At the worker service's start (S4): a list marked as running was being scanned by the previous worker, which has
 * stopped (an update or a restart), so it is due again at once instead of waiting 3 hours.
 */
export async function releaseRunningLists(options: { db?: Db } = {}): Promise<number> {
  const db = options.db ?? (await getDb());
  const rows = await db
    .update(scanLists)
    .set({ runningSince: null })
    .where(isNotNull(scanLists.runningSince))
    .returning({ id: scanLists.id });
  return rows.length;
}

/** The Telegram message after a scan with changes (English, values escaped). Pure. */
export function changesMessage(name: string, listId: string, summary: ChangeSummary, site: URL): string {
  const link = new URL(`/en/account/lists/${listId}`, site).toString();
  const parts = [
    `${summary.wallets} wallet${summary.wallets === 1 ? "" : "s"} changed`,
    summary.up ? `${summary.up} balance${summary.up === 1 ? "" : "s"} up` : "",
    summary.down ? `${summary.down} down` : "",
    summary.funded ? `${summary.funded} newly funded` : "",
    summary.emptied ? `${summary.emptied} emptied` : "",
  ].filter(Boolean);
  return (
    `<b>Saved list: ${escapeHtml(name)}</b>\n${escapeHtml(parts.join(" · "))}.` +
    (isPublicSite(site) ? `\n${escapeHtml(link)}` : "")
  );
}

/**
 * Worker round: runs the oldest due list of a Pro member (one per round; the round repeats every few minutes).
 * Lists of people whose Pro ended stay saved and wait. Never throws for one list's problem.
 */
export async function runDueList(
  options: {
    db?: Db;
    now?: () => Date;
    scanner?: Scanner;
    send?: (chat: string, html: string) => Promise<void>;
  } = {},
): Promise<{ ran: string | null; changes: number }> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? (() => new Date());
  const scanner = options.scanner ?? engineScanner;
  const start = now();
  const staleBefore = new Date(start.getTime() - STALE_MS);
  const [due] = await db
    .select({ list: scanLists, plan: users.plan, planUntil: users.planUntil, chat: users.telegramChatId })
    .from(scanLists)
    .innerJoin(users, eq(users.id, scanLists.userId))
    .where(
      and(
        isNotNull(scanLists.nextRunAt),
        lte(scanLists.nextRunAt, start),
        gt(users.planUntil, start),
        or(isNull(scanLists.runningSince), lt(scanLists.runningSince, staleBefore)),
      ),
    )
    .orderBy(asc(scanLists.nextRunAt))
    .limit(1);
  if (!due || tierOf({ plan: due.plan, planUntil: due.planUntil }, start) !== "pro") return { ran: null, changes: 0 };
  const list = due.list;
  // Claim it (another process or round can't take the same list).
  const claimed = await db
    .update(scanLists)
    .set({ runningSince: start })
    .where(and(eq(scanLists.id, list.id), or(isNull(scanLists.runningSince), lt(scanLists.runningSince, staleBefore))))
    .returning({ id: scanLists.id });
  if (claimed.length === 0) return { ran: null, changes: 0 };
  // "Scan now" (or the first scan after saving) when the list wasn't due by its schedule yet.
  const scheduledAt = list.lastRunAt ? nextRunAt(list.schedule as Schedule, list.lastRunAt) : null;
  const manual = !scheduledAt || list.nextRunAt!.getTime() < scheduledAt.getTime() - 60_000;
  try {
    const outcome = await scanner(`list:${list.id}`, {
      chains: list.chains,
      addresses: list.addresses,
      tokens: list.tokens,
    });
    if (outcome === "busy") {
      // The scan line is full: try again in a few minutes.
      await db.update(scanLists).set({ runningSince: null }).where(eq(scanLists.id, list.id));
      return { ran: null, changes: 0 };
    }
    const index = new Map(list.addresses.map((a, i) => [a.toLowerCase(), i]));
    const chains: Record<string, SnapshotChain> = {};
    for (const chain of list.chains) {
      const c = outcome.chains[chain];
      chains[chain] = snapshotChain(index, c?.rows ?? [], c?.tokens ?? [], c?.block ?? null, c?.prices ?? null);
    }
    const snapshot: Snapshot = { wallets: list.addresses.length, chains };
    const [previous] = await db
      .select({ snapshot: scanResults.snapshot })
      .from(scanResults)
      .where(eq(scanResults.listId, list.id))
      .orderBy(desc(scanResults.finishedAt))
      .limit(1);
    const compared = previous ? compareSnapshots(previous.snapshot as Snapshot, snapshot) : null;
    const finished = now();
    await db.transaction(async (tx) => {
      await tx.insert(scanResults).values({
        listId: list.id,
        trigger: manual ? "manual" : "scheduled",
        complete: outcome.complete,
        snapshot,
        changes: compared,
        startedAt: start,
        finishedAt: finished,
      });
      // Keep the newest few.
      const kept = await tx
        .select({ id: scanResults.id })
        .from(scanResults)
        .where(eq(scanResults.listId, list.id))
        .orderBy(desc(scanResults.finishedAt))
        .limit(KEEP_RESULTS);
      await tx.delete(scanResults).where(
        and(
          eq(scanResults.listId, list.id),
          sql`${scanResults.id} not in (${sql.join(
            kept.map((k) => sql`${k.id}`),
            sql`, `,
          )})`,
        ),
      );
      await tx
        .update(scanLists)
        .set({
          runningSince: null,
          lastRunAt: finished,
          nextRunAt: nextRunAt(list.schedule as Schedule, finished),
        })
        .where(eq(scanLists.id, list.id));
    });
    await recordUsage(list.userId, {
      kind: "saved-scan",
      wallets: list.wallets,
      chains: list.chains.length,
      freeUse: true,
      credits: 0,
    }).catch(() => {});
    const changed = compared?.summary.wallets ?? 0;
    if (changed > 0 && list.alerts && due.chat) {
      const send =
        options.send ?? (telegramConfigured() ? (chat: string, html: string) => sendTelegramMessage(chat, html) : null);
      if (send)
        await send(due.chat, changesMessage(list.name, list.id, compared!.summary, siteUrl)).catch((error: unknown) =>
          console.warn(`[crypy] saved list alert not sent: ${redactKeys((error as Error)?.message ?? "failed")}`),
        );
    }
    return { ran: list.id, changes: changed };
  } catch (error) {
    // Try again at the next round, not in a loop: the list is released and keeps its due time.
    await db
      .update(scanLists)
      .set({ runningSince: null })
      .where(eq(scanLists.id, list.id))
      .catch(() => {});
    throw error;
  }
}
