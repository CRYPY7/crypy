import "server-only";
import { unitsToUsd } from "@/server/chains/evm/alchemy-plan";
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
  // Alchemy is a paid plan with a monthly budget (2026-12-08); the others are free plans.
  const share = line.provider === "alchemy" ? "today's share of the Alchemy budget" : "today's share of its free plan";
  return {
    check: line.provider,
    kind: "problem",
    detail: null,
    minutes: null,
    what:
      line.step >= 1
        ? `has used ${share} (${n.format(line.used)} of ${n.format(line.limit)} ${line.unit}); other providers answer until midnight UTC.`
        : `has used ${percent}% of ${share} (${n.format(line.used)} of ${n.format(line.limit)} ${line.unit}).`,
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

/**
 * Alchemy Pay As You Go (2026-12-08): a Telegram message to the admins when this month's spend passes 50%, 80% and
 * 100% of what the site may spend (the monthly budget minus the 10% kept for the owner's PC), once per step and month.
 * At 100% the daily limit is zero: Alchemy is skipped for the rest of the month and the free nodes answer.
 */
export const MONTH_STEPS = [0.5, 0.8, 1] as const;

export interface MonthLine {
  /** Units spent this month, today included. */
  spent: number;
  /** Units the site may spend this month (monthly × MONTH_MARGIN). */
  allowance: number;
  usdPerMillion: number | null;
}

/** The month step newly passed (or null), remembering it. Exported for tests. */
export function newMonthStep(line: MonthLine, month: string): number | null {
  for (const key of sent) if (key.startsWith("month|") && !key.startsWith(`month|${month}|`)) sent.delete(key);
  if (line.allowance <= 0) return null;
  const step = [...MONTH_STEPS].reverse().find((s) => line.spent / line.allowance >= s);
  if (step === undefined || sent.has(`month|${month}|${step}`)) return null;
  for (const s of MONTH_STEPS) if (s <= step) sent.add(`month|${month}|${s}`);
  return step;
}

export function monthMessage(line: MonthLine, step: number): Transition {
  const n = new Intl.NumberFormat("en");
  const usd = (units: number) =>
    line.usdPerMillion === null ? "" : ` ($${unitsToUsd(units, line.usdPerMillion).toFixed(2)})`;
  const amounts = `${n.format(line.spent)}${usd(line.spent)} of ${n.format(line.allowance)}${usd(line.allowance)} units`;
  return {
    check: "alchemy",
    kind: "problem",
    detail: null,
    minutes: null,
    what:
      step >= 1
        ? `has used this month's budget for the site (${amounts}): it is skipped until the 1st and the free nodes answer. Raise ALCHEMY_MONTHLY_BUDGET_USD to continue.`
        : `has used ${Math.round(step * 100)}% of this month's budget for the site (${amounts}).`,
  };
}

/** This month's Alchemy spend (null until the earlier days' use has been read from the database). */
export function alchemyMonthLine(): MonthLine | null {
  const alchemy = usageSnapshot().find((u) => u.provider === "alchemy")?.alchemy;
  if (!alchemy || alchemy.monthSpent === null) return null;
  return { spent: alchemy.monthSpent, allowance: alchemy.monthAllowance, usdPerMillion: alchemy.usdPerMillion };
}

export async function watchAlchemyMonth(now = Date.now()): Promise<number> {
  const line = alchemyMonthLine();
  if (!line) return 0;
  const step = newMonthStep(line, new Date(now).toISOString().slice(0, 7));
  if (step === null) return 0;
  return notifyAdmins([monthMessage(line, step)], () => "Alchemy");
}

/** Test helper. */
export function resetBudgetWatch(): void {
  sent.clear();
}
