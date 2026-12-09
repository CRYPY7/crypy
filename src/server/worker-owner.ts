import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { restartHeartbeats } from "@/server/health/jobs";

/**
 * Stabilization S4 (B-023): updates without a gap. On the server, update.sh starts the new version beside the old
 * one on the other port (crypy@3000 / crypy@3001), moves nginx to it once it answers, and only then stops the old
 * one. For those seconds two processes run; the background worker (alerts checker and delivery, Telegram bot,
 * health checks, daily token checks, housekeeping) must run in only one of them, or alerts could go out twice and
 * two processes would read the bot's messages.
 *
 * So, on the server, each process knows its name and runs the worker only while `.crypy-worker` in the app folder
 * names it. Since S4 (2026-12-03) the background work has its own service (crypy-worker, CRYPY_ROLE=worker, named
 * "worker"); the website instances are named by their port (CRYPY_INSTANCE_PORT). update.sh names the worker once it
 * runs, and names the live website instance instead if the worker doesn't start, so the background work never stops.
 * The file is read at most every 5 s. A process without a name (the owner's PC, tests) or without the file is the
 * owner, as before.
 */
const READ_EVERY_MS = 5_000;
let cached: { at: number; owner: boolean } | null = null;

/** This process's name in `.crypy-worker`: "worker" for the worker service, else the website instance's port. */
export function processName(): string | null {
  if (process.env.CRYPY_ROLE?.trim() === "worker") return "worker";
  return process.env.CRYPY_INSTANCE_PORT?.trim() || null;
}

export function isWorkerOwner(now = Date.now()): boolean {
  const name = processName();
  if (!name) return true;
  if (cached && now - cached.at < READ_EVERY_MS) return cached.owner;
  let owner = true;
  try {
    const named = readFileSync(join(process.cwd(), ".crypy-worker"), "utf8").trim();
    owner = named === "" || named === name;
  } catch {
    owner = true;
  }
  if (cached && !cached.owner && owner) restartHeartbeats(now);
  if (cached && cached.owner !== owner)
    console.log(`[crypy] background worker ${owner ? "taken over by" : "handed over from"} this process (${name})`);
  cached = { at: now, owner };
  return owner;
}

/** For tests. */
export function resetWorkerOwner() {
  cached = null;
}
