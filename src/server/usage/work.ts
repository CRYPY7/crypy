import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { isBackground } from "@/server/background";

/**
 * U1 (2026-12-05): which tool spends the node requests. Every visitor request that goes through `observe(tool, …)` runs
 * inside `withWork(tool, …)`, and every node request counted by the provider meter is added to that tool's line here:
 * requests by provider kind, plus Alchemy units and the extra plans' units. Background work is "background"; reads
 * that start outside a tool (page caches refreshing, sections not yet labelled) are "other".
 *
 * Numbers only, per server process, for the current UTC day (reset at midnight and on restart). A read shared by
 * several visitors (one fresh read per wallet and chain) is counted once, for the visitor who started it.
 */
const key = Symbol.for("crypy.workLabel");
const holder = globalThis as unknown as Record<symbol, AsyncLocalStorage<string> | undefined>;
const store: AsyncLocalStorage<string> = (holder[key] ??= new AsyncLocalStorage<string>());

export function withWork<T>(label: string, task: () => T): T {
  return store.run(label, task);
}

export function currentWork(): string {
  if (isBackground()) return "background";
  return store.getStore() ?? "other";
}

export interface WorkLine {
  /** Visitor requests to this tool (from `observe`). */
  visits: number;
  publicRequests: number;
  extraRequests: number;
  alchemyRequests: number;
  alchemyUnits: number;
  /** Units of the extra providers' plans, all plans added together (CU, credits… mixed: a rough size only). */
  extraUnits: number;
}

interface Day {
  day: string;
  lines: Map<string, WorkLine>;
}

const dayKey = Symbol.for("crypy.workUsage");
const dayHolder = globalThis as unknown as Record<symbol, Day | undefined>;
const empty = (): WorkLine => ({
  visits: 0,
  publicRequests: 0,
  extraRequests: 0,
  alchemyRequests: 0,
  alchemyUnits: 0,
  extraUnits: 0,
});

function line(label: string, now = Date.now()): WorkLine {
  const day = new Date(now).toISOString().slice(0, 10);
  let d = dayHolder[dayKey];
  if (!d || d.day !== day) d = dayHolder[dayKey] = { day, lines: new Map() };
  let entry = d.lines.get(label);
  if (!entry) {
    // Labels are tool ids from code, never visitor input; capped anyway.
    if (d.lines.size >= 100) label = "other";
    entry = d.lines.get(label) ?? empty();
    d.lines.set(label, entry);
  }
  return entry;
}

export function noteVisit(label: string): void {
  line(label).visits += 1;
}

export function noteNodeRequest(kind: "alchemy" | "extra" | "public", units: number): void {
  const entry = line(currentWork());
  if (kind === "public") entry.publicRequests += 1;
  else if (kind === "extra") {
    entry.extraRequests += 1;
    entry.extraUnits += units;
  } else {
    entry.alchemyRequests += 1;
    entry.alchemyUnits += units;
  }
}

/** Today's lines, largest node use first. */
export function workSnapshot(): ({ label: string } & WorkLine)[] {
  const d = dayHolder[dayKey];
  if (!d || d.day !== new Date().toISOString().slice(0, 10)) return [];
  return [...d.lines.entries()]
    .map(([label, l]) => ({ label, ...l }))
    .sort(
      (a, b) =>
        b.publicRequests +
        b.extraRequests +
        b.alchemyRequests -
        (a.publicRequests + a.extraRequests + a.alchemyRequests),
    );
}

/** Test helper. */
export function resetWork(): void {
  delete dayHolder[dayKey];
}
