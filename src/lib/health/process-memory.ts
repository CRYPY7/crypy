/**
 * Site health 2026-12-09 (server memory 5–9% free): each server process (website instances, background worker) reports
 * its own memory every minute, so the Memory check can say which process holds it. Pure, unit-tested.
 */
export interface ProcessMemory {
  /** "worker", a website port ("3000", "3001") or "main" (one process doing everything: the PC, tests). */
  name: string;
  /** Resident memory of the whole process, and the JavaScript heap in use and its limit, in MB. */
  rssMb: number;
  heapMb: number;
  heapLimitMb: number;
  /** When it reported (ms). */
  at: number;
}

/** Reports older than this belong to a process that stopped. */
export const REPORT_FRESH_MS = 3 * 60_000;

const label = (name: string) => (name === "worker" ? "worker" : name === "main" ? "server" : `website ${name}`);

/** "worker 410 MB, website 3001 620 MB" (biggest first); empty without fresh reports. */
export function describeProcesses(reports: ProcessMemory[], now: number): string {
  return reports
    .filter((r) => now - r.at <= REPORT_FRESH_MS)
    .sort((a, b) => b.rssMb - a.rssMb)
    .map((r) => `${label(r.name)} ${r.rssMb} MB`)
    .join(", ");
}

/**
 * More than one website instance reporting for a long time means an old one was never stopped (an update's switch
 * runs two for under a minute). Returns the extra instances' names.
 */
export const EXTRA_FRESH_MS = 90_000;
export function extraWebsites(reports: ProcessMemory[], now: number): string[] {
  // A shorter window here: a stopped instance's last report shouldn't count as running for long after an update.
  const web = reports
    .filter((r) => now - r.at <= EXTRA_FRESH_MS && r.name !== "worker" && r.name !== "main")
    .sort((a, b) => b.at - a.at);
  return web.length > 1 ? web.slice(1).map((r) => r.name) : [];
}
