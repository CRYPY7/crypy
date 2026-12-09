import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { type Limits, LIMITS, type Tier, tierOf } from "@/lib/plans/plans";
import { currentUser } from "@/server/auth/request";
import { type Db, getDb } from "@/server/db/client";
import { usageCounts, users } from "@/server/db/schema";
import { clientKey } from "@/server/rate-limit";

/**
 * Who is asking, at which plan level (lib/plans/plans.ts). Visitors are counted by a hash of their network address
 * and the day (a new value every day, so counts can't be linked across days or back to the address).
 */
export interface Access {
  tier: Tier;
  limits: Limits;
  userId: string | null;
  address: string | null;
  planUntil: Date | null;
  scanCredits: number;
  /** Key for daily counts: `u:<user id>` or `v:<hash>`. */
  subject: string;
}

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function visitorSubject(key: string, now = new Date()): string {
  return `v:${createHash("sha256")
    .update(`crypy-usage:${utcDay(now)}:${key}`)
    .digest("hex")
    .slice(0, 32)}`;
}

export async function accessFor(
  user: { userId: string; address: string } | null,
  visitorKey: string,
  options: { db?: Db; now?: Date } = {},
): Promise<Access> {
  const now = options.now ?? new Date();
  if (!user) {
    return {
      tier: "visitor",
      limits: LIMITS.visitor,
      userId: null,
      address: null,
      planUntil: null,
      scanCredits: 0,
      subject: visitorSubject(visitorKey, now),
    };
  }
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select({ plan: users.plan, planUntil: users.planUntil, scanCredits: users.scanCredits })
    .from(users)
    .where(eq(users.id, user.userId));
  const tier = tierOf(row ?? null, now);
  return {
    tier,
    limits: LIMITS[tier],
    userId: user.userId,
    address: user.address,
    planUntil: row?.planUntil ?? null,
    scanCredits: row?.scanCredits ?? 0,
    subject: `u:${user.userId}`,
  };
}

/**
 * Browser test runs only: a test can see a page as another plan with the `x-crypy-test-plan` header (Pro pages can't
 * be bought in a test: payments are checked on-chain). Honoured only when CRYPY_TEST_PLAN_HEADER=1 (set by
 * playwright.config.ts, never in production) and the request comes from the documentation address range
 * 203.0.113.0/24 (TEST-NET-3, never routed on the internet) that the tests use.
 */
export function withTestPlan(access: Access, headers: Headers): Access {
  if (process.env.CRYPY_TEST_PLAN_HEADER !== "1") return access;
  if (!clientKey(headers).startsWith("203.0.113.")) return access;
  const tier = headers.get("x-crypy-test-plan");
  if (tier !== "visitor" && tier !== "free" && tier !== "pro") return access;
  return { ...access, tier, limits: LIMITS[tier] };
}

/** The plan level for a request. A database problem counts the person as a visitor (never as Pro). */
export async function requestAccess(request: NextRequest): Promise<Access> {
  const key = clientKey(request.headers);
  try {
    const user = await currentUser(request);
    return withTestPlan(
      await accessFor(user ? { userId: user.userId, address: user.address } : null, key),
      request.headers,
    );
  } catch {
    return withTestPlan(await accessFor(null, key), request.headers);
  }
}

/** Today's counts of several limited features for a subject, in one query (features never used today are 0). */
export async function usedTodayMany(
  subject: string,
  features: readonly string[],
  options: { db?: Db; now?: Date } = {},
): Promise<Record<string, number>> {
  const db = options.db ?? (await getDb());
  const rows = await db
    .select({ feature: usageCounts.feature, count: usageCounts.count })
    .from(usageCounts)
    .where(
      and(
        eq(usageCounts.subject, subject),
        eq(usageCounts.day, utcDay(options.now)),
        inArray(usageCounts.feature, [...features]),
      ),
    );
  const counts = Object.fromEntries(features.map((f) => [f, 0]));
  for (const row of rows) counts[row.feature] = row.count;
  return counts;
}

/** Today's count of a limited feature for a subject. */
export async function usedToday(subject: string, feature: string, options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select({ count: usageCounts.count })
    .from(usageCounts)
    .where(
      and(eq(usageCounts.subject, subject), eq(usageCounts.feature, feature), eq(usageCounts.day, utcDay(options.now))),
    );
  return row?.count ?? 0;
}

/**
 * Takes one use if today's count is below `max` (one statement, so two requests at once can't both take the last
 * one). Returns false when the day's uses are spent.
 */
export async function takeUse(
  subject: string,
  feature: string,
  max: number,
  options: { db?: Db; now?: Date } = {},
): Promise<boolean> {
  if (max === Infinity) return true;
  if (max <= 0) return false;
  const db = options.db ?? (await getDb());
  const day = utcDay(options.now);
  const rows = await db
    .insert(usageCounts)
    .values({ subject, feature, day, count: 1 })
    .onConflictDoUpdate({
      target: [usageCounts.subject, usageCounts.feature, usageCounts.day],
      set: { count: sql`${usageCounts.count} + 1` },
      setWhere: sql`${usageCounts.count} < ${max}`,
    })
    .returning({ count: usageCounts.count });
  return rows.length > 0;
}

/** Gives a use back (a scan that couldn't start after all). */
export async function returnUse(subject: string, feature: string, options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  await db
    .update(usageCounts)
    .set({ count: sql`greatest(${usageCounts.count} - 1, 0)` })
    .where(
      and(eq(usageCounts.subject, subject), eq(usageCounts.feature, feature), eq(usageCounts.day, utcDay(options.now))),
    );
}

/** Hourly housekeeping: counts older than 7 days. */
export async function pruneUsage(options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const cutoff = new Date((options.now ?? new Date()).getTime() - 7 * 86_400_000);
  await db.delete(usageCounts).where(lt(usageCounts.day, utcDay(cutoff)));
}
