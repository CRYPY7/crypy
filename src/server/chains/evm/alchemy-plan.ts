/**
 * Which Alchemy plan the key is on, and what that allows (owner decision 2026-12-08: Pay As You Go, $50 a month).
 * Numbers from Alchemy's docs, read 2026-12-08:
 *   - Pay As You Go: $0.525 per million compute units, flat, no platform fee (pay-as-you-go-pricing-faq); 10,000 compute
 *     units per second to start (pricing-plans); eth_getLogs without a block-range limit on Ethereum, BNB, Base,
 *     Arbitrum and Polygon (eth-getlogs).
 *   - Free: 30M compute units a month, 300 per second, eth_getLogs at most 10 blocks.
 * Pure (the settings are passed in), so it is unit-tested; providers.ts and alchemy-pace.ts read it with the server's
 * settings.
 */
export type AlchemyPlanName = "payg" | "free";

export const FREE_MONTHLY_CU = 30_000_000;
/** Pay As You Go starts at 10,000 CU/s; CRYPY keeps 20% below it for timing differences and the owner's PC. */
export const PAYG_CU_PER_SECOND = 8_000;
/** Below the free plan's 300 CU/s (as before 2026-12-08). */
export const FREE_CU_PER_SECOND = 250;

export interface AlchemyPlanSettings {
  plan: AlchemyPlanName;
  budgetUsd: number;
  usdPerMillion: number;
  /** ALCHEMY_MONTHLY_CU: the month's units, whatever the plan. */
  monthlyOverride?: number;
  /** ALCHEMY_CU_PER_SECOND. */
  perSecondOverride?: number;
}

export interface AlchemyPlan {
  plan: AlchemyPlanName;
  /** Units CRYPY may spend this month (before the 10% margin of alchemy-budget.ts). */
  monthlyUnits: number;
  /** USD per million units: what the month's spend costs (null on the free plan). */
  usdPerMillion: number | null;
  /** The monthly budget in USD (null on the free plan). */
  budgetUsd: number | null;
  /** The per-second pace for the whole account (each process takes its share). */
  cuPerSecond: number;
  /** eth_getLogs over any block range (Pay As You Go) instead of 10 blocks (free). */
  wideLogs: boolean;
}

export function alchemyPlanFrom(settings: AlchemyPlanSettings): AlchemyPlan {
  const payg = settings.plan === "payg";
  const fromBudget = Math.floor((settings.budgetUsd / settings.usdPerMillion) * 1_000_000);
  return {
    plan: settings.plan,
    monthlyUnits: settings.monthlyOverride ?? (payg ? fromBudget : FREE_MONTHLY_CU),
    usdPerMillion: payg ? settings.usdPerMillion : null,
    budgetUsd: payg
      ? settings.monthlyOverride
        ? unitsToUsd(settings.monthlyOverride, settings.usdPerMillion)
        : settings.budgetUsd
      : null,
    cuPerSecond: settings.perSecondOverride ?? (payg ? PAYG_CU_PER_SECOND : FREE_CU_PER_SECOND),
    wideLogs: payg,
  };
}

/** What a number of units costs, in USD (rounded to cents). */
export function unitsToUsd(units: number, usdPerMillion: number): number {
  return Math.round((units / 1_000_000) * usdPerMillion * 100) / 100;
}
