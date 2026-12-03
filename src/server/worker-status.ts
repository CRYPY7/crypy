import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { workerStatus } from "@/server/db/schema";

/**
 * Small reports from the background worker service for the website (S4: they run in separate processes, so the
 * website can't read the worker's memory). Never throws.
 */
export async function saveWorkerStatus(key: string, data: unknown, now = new Date()): Promise<void> {
  try {
    const db = await getDb();
    await db
      .insert(workerStatus)
      .values({ key, data, updatedAt: now })
      .onConflictDoUpdate({ target: workerStatus.key, set: { data: sql`excluded.data`, updatedAt: now } });
  } catch {
    // A missed report is shown as "not known" by the reader.
  }
}

export async function readWorkerStatus<T>(key: string): Promise<{ data: T; updatedAt: Date } | null> {
  try {
    const db = await getDb();
    const [row] = await db.select().from(workerStatus).where(eq(workerStatus.key, key));
    return row ? { data: row.data as T, updatedAt: row.updatedAt } : null;
  } catch {
    return null;
  }
}
