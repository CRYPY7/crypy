import "server-only";
import { usageSnapshot } from "@/server/chains/evm/providers";
import { type Transition, notifyAdmins } from "./notify";

/**
 * U12 (2026-12-05): a Telegram message to the admins when a provider's free plan passes 70%, 90% and 100% of today's
 * share, once per provider, step and UTC day. Runs in the worker right after the usage counts are saved (all
 * processes' counts by then). Public nodes have no share and are never reported.
 */
export const STEPS = [0.7, 0.9, 1] as const;

const sentKey = Symbol.for("crypy.budgetWatchSent");
const holder = globalThis as unknown as Record<symbol, Set<string> | undefined>;
const sent: Set<string> = (holder[sentKey] ??= new Set());

export interface BudgetLine {
  provider: string;
  used: number;
  limit: number;
  unit: string;
}

/** The steps newly passed today (pure apart from the memory of what was sent). Exported for tests. */
export function newSteps(lines: readonly BudgetLine[], day: string): (BudgetLine & { step: number })[] {
  for (const key of sent) if (!key.startsWith(`${day}|`)) sent.delete(key);
  const found: (BudgetLine & { step: number })[] = [];
  for (const line of lines) {
    if (line.limit <= 0) continue;
    const share = line.used / line.limit;
    // Only the highest step passed, so a restart in the afternoon doesn't send three messages at once.
    const step = [...STEPS].reverse().find((s) => share >= s);
    if (step === undefined) continue;
    const key = `${day}|${line.provider}|${step}`;
    if (sent.has(key)) continue;
    for (const s of STEPS) if (s <= step) sent.add(`${day}|${line.provider}|${s}`);
    found.push({ ...line, step });
  }
  return found;
}

export function budgetMessage(line: BudgetLine & { step: number }): Transition {
  const percent = Math.round(line.step * 100);
  const n = new Intl.NumberFormat("en");
  return {
    check: line.provider,
    kind: "problem",
    detail: null,
    minutes: null,
    what:
      line.step >= 1
        ? `has used today's share of its free plan (${n.format(line.used)} of ${n.format(line.limit)} ${line.unit}); other providers answer until midnight UTC.`
        : `has used ${percent}% of today's share of its free plan (${n.format(line.used)} of ${n.format(line.limit)} ${line.unit}).`,
  };
}

export async function watchProviderBudgets(now = Date.now()): Promise<number> {
  const lines: BudgetLine[] = usageSnapshot()
    .filter((u) => u.limit !== null)
    .map((u) => ({
      provider: u.provider,
      used: u.units ?? u.requests,
      limit: u.limit!,
      unit: u.unit ?? (u.units !== undefined ? "units" : "requests"),
    }));
  const found = newSteps(lines, new Date(now).toISOString().slice(0, 10));
  if (!found.length) return 0;
  return notifyAdmins(found.map(budgetMessage), (provider) => provider);
}

/** Test helper. */
export function resetBudgetWatch(): void {
  sent.clear();
}
