import "server-only";
import { recentPayments } from "@/server/payments/service";
import { usageHistory } from "@/server/plans/usage";
import { LIMITS, tierOf } from "@/lib/plans/plans";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { getAddress } from "viem";
import { getChain } from "@/config/chains";
import { cleanLabel } from "@/lib/portfolio/input";
import {
  MAX_WATCH_ITEMS,
  type WatchItem,
  type WatchItemInput,
  type TokenRules,
  addressRulesSchema,
  largeTransferOn,
  ownWalletDefaults,
  tokenDefaults,
  tokenRulesSchema,
  watchOnlyDefaults,
} from "@/lib/watchlist/rules";
import { type Db, getDb } from "@/server/db/client";
import {
  accounts,
  alerts,
  portfolios,
  pushSubscriptions,
  scanLists,
  sessions,
  users,
  watchItems,
} from "@/server/db/schema";

/** A person's watchlist (M8). Every query is scoped to the signed-in user's id. */
type Row = typeof watchItems.$inferSelect;

const toItem = (row: Row): WatchItem => ({
  id: row.id,
  kind: row.kind as WatchItem["kind"],
  chain: row.chain,
  target: row.target,
  label: row.label,
  rules: row.rules as WatchItem["rules"],
  muted: row.muted,
  createdAt: row.createdAt.toISOString(),
});

export async function listWatchItems(userId: string, db?: Db): Promise<WatchItem[]> {
  const database = db ?? (await getDb());
  const rows = await database
    .select()
    .from(watchItems)
    .where(eq(watchItems.userId, userId))
    .orderBy(asc(watchItems.createdAt));
  return rows.map(toItem);
}

export type AddResult = { ok: true; item: WatchItem } | { ok: false; reason: "full" | "duplicate" | "chain" };

export async function addWatchItem(
  userId: string,
  ownAddress: string,
  input: WatchItemInput,
  db?: Db,
): Promise<AddResult> {
  const database = db ?? (await getDb());
  const target = getAddress(input.target.toLowerCase());
  let chain = "";
  let rules: WatchItem["rules"];
  if (input.kind === "token") {
    const config = getChain(input.chain);
    if (!config || config.status !== "live" || !config.capabilities.tokenSecurity)
      return { ok: false, reason: "chain" };
    chain = config.key;
    rules = input.rules ?? tokenDefaults;
  } else {
    rules = input.rules ?? (target.toLowerCase() === ownAddress.toLowerCase() ? ownWalletDefaults : watchOnlyDefaults);
  }
  return database.transaction(async (tx) => {
    // Lock the person's row so two adds at once can't both pass the limit check.
    const [owner] = await tx
      .select({ plan: users.plan, planUntil: users.planUntil })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    // Plan limit (lib/plans/plans.ts): items already watched stay when a plan ends; only new ones are refused.
    const max = LIMITS[tierOf(owner ?? null)].watchItems;
    const [{ value: total } = { value: 0 }] = await tx
      .select({ value: count() })
      .from(watchItems)
      .where(eq(watchItems.userId, userId));
    if (total >= Math.min(max, MAX_WATCH_ITEMS)) return { ok: false, reason: "full", max } as const;
    // F-126: a new token item may start with the large-transfer alert only on Pro, within the plan's token limit;
    // otherwise it is saved switched off (the person can turn it on later from the Watchlist).
    if (input.kind === "token" && largeTransferOn(rules as TokenRules)) {
      const large = LIMITS[tierOf(owner ?? null)].largeTransferAlerts;
      const tokens = await tx
        .select({ rules: watchItems.rules })
        .from(watchItems)
        .where(and(eq(watchItems.userId, userId), eq(watchItems.kind, "token")));
      if (tokens.filter((o) => largeTransferOn(o.rules as TokenRules)).length >= large) {
        const current = (rules as TokenRules).largeTransfer!;
        rules = { ...(rules as TokenRules), largeTransfer: { ...current, on: false } };
      }
    }
    const inserted = await tx
      .insert(watchItems)
      .values({ userId, kind: input.kind, chain, target, label: cleanLabel(input.label), rules })
      .onConflictDoNothing()
      .returning();
    if (!inserted[0]) return { ok: false, reason: "duplicate" } as const;
    return { ok: true, item: toItem(inserted[0]) } as const;
  });
}

export async function updateWatchItem(
  userId: string,
  id: string,
  patch: { label?: string; rules?: unknown; muted?: boolean },
  db?: Db,
): Promise<WatchItem | null | "invalid" | "pro" | "limit"> {
  const database = db ?? (await getDb());
  const [row] = await database
    .select()
    .from(watchItems)
    .where(and(eq(watchItems.id, id), eq(watchItems.userId, userId)));
  if (!row) return null;
  const values: Partial<Row> = {};
  if (patch.label !== undefined) values.label = cleanLabel(patch.label);
  if (patch.muted !== undefined) values.muted = patch.muted;
  if (patch.rules !== undefined) {
    // The rules must fit the item's kind (an address can't get token rules and the reverse).
    const parsed = (row.kind === "token" ? tokenRulesSchema : addressRulesSchema).safeParse(patch.rules);
    if (!parsed.success) return "invalid";
    // F-126: turning the large-transfer alert on is Pro only, for a limited number of tokens (each costs a search
    // every round). Items that already have it keep it when a plan ends; the checker skips them until Pro again.
    const wasOn = row.kind === "token" && largeTransferOn(row.rules as TokenRules);
    if (row.kind === "token" && largeTransferOn(parsed.data as TokenRules) && !wasOn) {
      const [owner] = await database
        .select({ plan: users.plan, planUntil: users.planUntil })
        .from(users)
        .where(eq(users.id, userId));
      const max = LIMITS[tierOf(owner ?? null)].largeTransferAlerts;
      if (max === 0) return "pro";
      const others = await database
        .select({ rules: watchItems.rules })
        .from(watchItems)
        .where(and(eq(watchItems.userId, userId), eq(watchItems.kind, "token")));
      if (others.filter((o) => largeTransferOn(o.rules as TokenRules)).length >= max) return "limit";
    }
    values.rules = parsed.data;
  }
  if (Object.keys(values).length === 0) return toItem(row);
  const [updated] = await database
    .update(watchItems)
    .set(values)
    .where(and(eq(watchItems.id, id), eq(watchItems.userId, userId)))
    .returning();
  return updated ? toItem(updated) : null;
}

export async function removeWatchItem(userId: string, id: string, db?: Db): Promise<boolean> {
  const database = db ?? (await getDb());
  const removed = await database
    .delete(watchItems)
    .where(and(eq(watchItems.id, id), eq(watchItems.userId, userId)))
    .returning();
  return removed.length > 0;
}

/** Everything CRYPY stores about a person, as plain JSON ("Download my data"). Session tokens are never included. */
export async function exportAccount(userId: string, db?: Db) {
  const database = db ?? (await getDb());
  const [user] = await database.select().from(users).where(eq(users.id, userId));
  const wallets = await database.select().from(accounts).where(eq(accounts.userId, userId));
  const signedIn = await database
    .select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(eq(sessions.userId, userId));
  return {
    exportedAt: new Date().toISOString(),
    account: user
      ? {
          createdAt: user.createdAt.toISOString(),
          plan: user.plan,
          planUntil: user.planUntil?.toISOString() ?? null,
          scanCredits: user.scanCredits,
          singleStatements: user.statementCredits,
        }
      : null,
    usage: await usageHistory(userId, { db: database, limit: 200 }),
    payments: await recentPayments(userId, { db: database, limit: 100 }),
    wallets: wallets.map((w) => ({ accountId: w.accountId, addedAt: w.createdAt.toISOString() })),
    sessions: signedIn.map((s) => ({ startedAt: s.createdAt.toISOString(), expiresAt: s.expiresAt.toISOString() })),
    watchlist: await listWatchItems(userId, database),
    savedLists: (await database.select().from(scanLists).where(eq(scanLists.userId, userId))).map((l) => ({
      name: l.name,
      addresses: l.addresses,
      chains: l.chains,
      tokens: l.tokens,
      schedule: l.schedule,
      alerts: l.alerts,
      createdAt: l.createdAt.toISOString(),
      lastRunAt: l.lastRunAt?.toISOString() ?? null,
    })),
    telegram: user?.telegramChatId
      ? { chatId: user.telegramChatId, username: user.telegramUsername, linkedAt: user.telegramLinkedAt?.toISOString() }
      : null,
    // Browser notifications (F-225): where each browser receives them. The browser's encryption secret isn't included.
    browserNotifications: (
      await database.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId))
    ).map((p) => ({
      pushAddress: p.endpoint,
      addedAt: p.createdAt.toISOString(),
      lastSentAt: p.lastSentAt?.toISOString() ?? null,
    })),
    quietHours: user ? { on: user.quietOn, start: user.quietStart, end: user.quietEnd, timeZone: user.timeZone } : null,
    alertLanguage: user?.locale ?? null,
    alerts: (await database.select().from(alerts).where(eq(alerts.userId, userId)).orderBy(desc(alerts.createdAt))).map(
      (a) => ({
        at: a.createdAt.toISOString(),
        kind: a.kind,
        chain: a.chain,
        title: a.title,
        details: a.details,
        status: a.status,
        sentAt: a.sentAt?.toISOString() ?? null,
      }),
    ),
    portfolio: (await database.select().from(portfolios).where(eq(portfolios.userId, userId)))[0]?.data ?? null,
  };
}

/** Deletes the person and everything linked to them (wallets, sessions, watchlist, Telegram link, notification
 * browsers, alert history,
 * synced portfolio: ON DELETE CASCADE). */
export async function deleteAccount(userId: string, db?: Db): Promise<void> {
  const database = db ?? (await getDb());
  await database.delete(users).where(eq(users.id, userId));
}
