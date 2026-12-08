import "server-only";
import { serverEnv } from "@/server/env";
import { type AlchemyPlan, alchemyPlanFrom } from "./alchemy-plan";

/** The Alchemy plan from this server's settings (fixed for the life of the process). */
export const alchemyPlan: AlchemyPlan = alchemyPlanFrom({
  plan: serverEnv.ALCHEMY_PLAN,
  budgetUsd: serverEnv.ALCHEMY_MONTHLY_BUDGET_USD,
  usdPerMillion: serverEnv.ALCHEMY_USD_PER_MILLION_CU,
  monthlyOverride: serverEnv.ALCHEMY_MONTHLY_CU,
  perSecondOverride: serverEnv.ALCHEMY_CU_PER_SECOND,
});
