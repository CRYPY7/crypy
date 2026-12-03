import "server-only";
import { and, desc, eq, lt } from "drizzle-orm";
import { type Db, getDb } from "@/server/db/client";
import { usageEvents } from "@/server/db/schema";

/** One line of a signed-in person's usage history ("Plan and usage" page). */
export interface UsageEvent {
  kind: string;
  wallets: number;
  chains: number;
  freeUse: boolean;
  credits: number;
  at: string;
}

const KEEP_DAYS = 400;

export async function recordUsage(
  userId: string,
  event: Omit<UsageEvent, "at">,
  options: { db?: Db; now?: Date } = {},
): Promise<void> {
  const db = options.db ?? (await getDb());
  await db.insert(usageEvents).values({ userId, ...event, createdAt: options.now ?? new Date() });
}

export async function usageHistory(userId: string, options: { db?: Db; limit?: number } = {}): Promise<UsageEvent[]> {
  const db = options.db ?? (await getDb());
  const rows = await db
    .select()
    .from(usageEvents)
    .where(eq(usageEvents.userId, userId))
    .orderBy(desc(usageEvents.createdAt))
    .limit(Math.min(options.limit ?? 50, 200));
  return rows.map((r) => ({
    kind: r.kind,
    wallets: r.wallets,
    chains: r.chains,
    freeUse: r.freeUse,
    credits: r.credits,
    at: r.createdAt.toISOString(),
  }));
}

export async function pruneUsageEvents(options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const cutoff = new Date((options.now ?? new Date()).getTime() - KEEP_DAYS * 86_400_000);
  await db.delete(usageEvents).where(and(lt(usageEvents.createdAt, cutoff)));
}
