import "server-only";
import { rateShare } from "@/server/role";

/**
 * U4: per-second limits of the extra providers' free plans (provider-plans.ts `perSecond`, in the plan's units), kept
 * like Alchemy's (alchemy-pace.ts): one bucket per provider account and server process, refilled continuously at 80%
 * of the plan's rate times this process's share (S4: website and worker run side by side). Inside the provider rotation
 * a request that doesn't fit right now goes to the next provider at once; a single-provider client waits briefly.
 */
export const PACE_MARGIN = 0.8;

interface Bucket {
  level: number;
  at: number;
  rate: number;
}

const key = Symbol.for("crypy.providerPace");
const holder = globalThis as unknown as Record<symbol, Map<string, Bucket> | undefined>;
const buckets: Map<string, Bucket> = (holder[key] ??= new Map());

function bucket(name: string, perSecond: number, now: number): Bucket {
  const rate = Math.max(1, perSecond * PACE_MARGIN * rateShare());
  let b = buckets.get(name);
  if (!b || b.rate !== rate) {
    b = { level: rate, at: now, rate };
    buckets.set(name, b);
  }
  // At most one second's worth, so a quiet minute never allows a burst above the plan's limit.
  b.level = Math.min(rate, b.level + ((now - b.at) / 1000) * rate);
  b.at = now;
  return b;
}

export class ProviderBusyError extends Error {
  constructor(name: string) {
    super(`${name}'s per-second limit is in use; another provider answers this request`);
    this.name = "ProviderBusyError";
  }
}

/** Takes the units if they fit this second; false = ask another provider. */
export function takeProviderNow(name: string, perSecond: number, units: number, now = Date.now()): boolean {
  const b = bucket(name, perSecond, now);
  // A request costing more than a full second's worth is let through when the bucket is full, else it would never go.
  if (b.level < Math.min(units, b.rate)) return false;
  b.level -= units;
  return true;
}

/** Waits (up to maxWaitMs) until the units fit; throws ProviderBusyError when that would take longer. */
export async function waitForProvider(name: string, perSecond: number, units: number, maxWaitMs: number) {
  const now = Date.now();
  const b = bucket(name, perSecond, now);
  const need = Math.min(units, b.rate);
  const wait = b.level >= need ? 0 : Math.ceil(((need - b.level) / b.rate) * 1000);
  if (wait > maxWaitMs) throw new ProviderBusyError(name);
  b.level -= units;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/** Test helper. */
export function resetProviderPace(): void {
  buckets.clear();
}
