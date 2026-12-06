import "server-only";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { serverEnv } from "@/server/env";

/**
 * Outage drill (stabilization S2): makes reading a chain fail as if every provider were down, to check that pages
 * still show a result. Two operator-only switches, both off unless set in the server's own settings:
 * - CRYPY_FAULT_CHAINS (staging): these chains are down for everyone;
 * - CRYPY_FAULT_FILE (browser tests): lines "chain" or "chain:address" in that file (down), or
 *   "slow:chain:address" (4 s late), so one test can change one address without touching others running at once.
 */
export class ChainFaultError extends Error {
  constructor(chain: string) {
    super(`Outage drill: ${chain} is set as down`);
    this.name = "ChainFaultError";
  }
}

let fileCache: { at: number; lines: Set<string>; changedAt: number } | null = null;

function fileFaults(): Set<string> {
  return readFaultFile().lines;
}

function readFaultFile(): { lines: Set<string>; changedAt: number } {
  const path = serverEnv.CRYPY_FAULT_FILE;
  if (!path) return { lines: new Set(), changedAt: 0 };
  if (fileCache && Date.now() - fileCache.at < 500) return fileCache;
  let lines = new Set<string>();
  let changedAt = 0;
  try {
    const full = join(/* turbopackIgnore: true */ process.cwd(), path);
    changedAt = statSync(full).mtimeMs;
    lines = new Set(
      readFileSync(full, "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim().toLowerCase())
        .filter(Boolean),
    );
  } catch {
    // No file: nothing is down.
  }
  fileCache = { at: Date.now(), lines, changedAt };
  return fileCache;
}

/** True when an outage drill sets this chain (or this chain for this address or token) as down. */
export function chainDown(chain: string, subject?: string): boolean {
  if (serverEnv.CRYPY_FAULT_CHAINS.includes(chain)) return true;
  const faults = fileFaults();
  if (faults.size === 0) return false;
  return faults.has(chain) || (!!subject && faults.has(`${chain}:${subject.toLowerCase()}`));
}

/**
 * When an outage drill sets this chain as down or slow for this subject: since when (the drill file's change time;
 * always for CRYPY_FAULT_CHAINS), else null. A reading kept from before that mustn't answer for the drilled chain.
 */
export function chainDrilledSince(chain: string, subject: string): number | null {
  if (serverEnv.CRYPY_FAULT_CHAINS.includes(chain)) return Number.POSITIVE_INFINITY;
  const { lines, changedAt } = readFaultFile();
  if (lines.size === 0) return null;
  const s = subject.toLowerCase();
  return lines.has(chain) || lines.has(`${chain}:${s}`) || lines.has(`slow:${chain}:${s}`) ? changedAt : null;
}

/** Throws when this chain (or this chain for this address or token) is set as down by an outage drill. */
export function assertChainUp(chain: string, subject?: string): void {
  if (chainDown(chain, subject)) throw new ChainFaultError(chain);
}

/** As `assertChainUp`, plus file lines "slow:chain:address": that read waits 4 s first (a slow provider). */
export async function chainDrill(chain: string, subject?: string): Promise<void> {
  assertChainUp(chain, subject);
  const faults = fileFaults();
  if (subject && faults.has(`slow:${chain}:${subject.toLowerCase()}`))
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
}

const SLOW_MS = 4_000;

if (serverEnv.CRYPY_FAULT_CHAINS.length > 0)
  console.warn(
    `[crypy] outage drill on: ${serverEnv.CRYPY_FAULT_CHAINS.join(", ")} treated as down (CRYPY_FAULT_CHAINS)`,
  );
