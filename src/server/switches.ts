import "server-only";
import { eq } from "drizzle-orm";
import { type Db, getDb } from "@/server/db/client";
import { workerStatus } from "@/server/db/schema";

/**
 * Tools the owner can pause from the admin dashboard without a deployment. A switch is one row in `worker_status`
 * ("switch:<name>"); no row means on. Read at most every 15 seconds per process. When the database can't be read the
 * last known answer is used (on at first): the tools themselves need the database anyway.
 */
export const SWITCHES = ["wallet-statement"] as const;
export type SwitchName = (typeof SWITCHES)[number];
const READ_EVERY_MS = 15_000;
const seen = new Map<SwitchName, { on: boolean; at: number }>();

export async function switchOn(name: SwitchName, options: { db?: Db; now?: number } = {}): Promise<boolean> {
  const now = options.now ?? Date.now();
  const last = seen.get(name);
  if (last && now - last.at < READ_EVERY_MS) return last.on;
  try {
    const db = options.db ?? (await getDb());
    const [row] = await db
      .select()
      .from(workerStatus)
      .where(eq(workerStatus.key, `switch:${name}`));
    const on = (row?.data as { on?: unknown } | undefined)?.on !== false;
    seen.set(name, { on, at: now });
    return on;
  } catch {
    return last?.on ?? true;
  }
}

export async function setSwitch(name: SwitchName, on: boolean, options: { db?: Db; now?: number } = {}) {
  const db = options.db ?? (await getDb());
  const values = { data: { on }, updatedAt: new Date(options.now ?? Date.now()) };
  await db
    .insert(workerStatus)
    .values({ key: `switch:${name}`, ...values })
    .onConflictDoUpdate({ target: workerStatus.key, set: values });
  seen.set(name, { on, at: options.now ?? Date.now() });
}
