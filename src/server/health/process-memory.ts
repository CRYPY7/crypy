import "server-only";
import { getHeapStatistics } from "node:v8";
import { like } from "drizzle-orm";
import type { ProcessMemory } from "@/lib/health/process-memory";
import { getDb } from "@/server/db/client";
import { workerStatus } from "@/server/db/schema";
import { saveWorkerStatus } from "@/server/worker-status";
import { processName } from "@/server/worker-owner";

const MB = 1_048_576;
const PREFIX = "memory:";

/** Saves this process's memory (every minute, every process). Never throws. */
export async function saveProcessMemory(now = Date.now()): Promise<void> {
  const name = processName() ?? "main";
  const { rss, heapUsed } = process.memoryUsage();
  const report: ProcessMemory = {
    name,
    rssMb: Math.round(rss / MB),
    heapMb: Math.round(heapUsed / MB),
    heapLimitMb: Math.round(getHeapStatistics().heap_size_limit / MB),
    at: now,
  };
  await saveWorkerStatus(`${PREFIX}${name}`, report, new Date(now));
}

/** Every process's last report (stale ones included; the caller filters by age). Empty on error. */
export async function readProcessMemory(): Promise<ProcessMemory[]> {
  try {
    const db = await getDb();
    const rows = await db
      .select()
      .from(workerStatus)
      .where(like(workerStatus.key, `${PREFIX}%`));
    return rows.map((row) => row.data as ProcessMemory).filter((r) => typeof r?.rssMb === "number");
  } catch {
    return [];
  }
}
