/**
 * The free plan of each extra provider (U4, owner-approved 2026-12-05), in the provider's own units, as published on
 * its official pages (checked 2026-12-05; re-check before changing a number):
 *
 * - NodeReal (docs.nodereal.io/docs/pricing-plan, /compute-units-cus): 10M CU a month, 150 CU/s per key.
 * - Ankr (ankr.com/docs/rpc-service/service-plans): 200M API credits a month, 200 credits per EVM request, ~30 req/s;
 *   700 per Advanced API request (ankr.com/docs/advanced-api/pricing, checked 2026-12-10).
 * - Infura (docs.infura.io/get-started/pricing, /credit-cost): 3M credits a day, 500 credits/s.
 * - dRPC (docs.drpc.org/pricing/requests): 50M CU per 30 days; about 20 CU per request on the owner's dashboard.
 * - Chainstack (chainstack.com/pricing, docs.chainstack.com/docs/rps-plan-limits): 3M request units a month, 25 RPS.
 * - Blockscout (docs.blockscout.com/devs/pro-api, checked 2026-12-10): 100K credits a day, 5 requests/s, 20 credits a
 *   call; not Base, and not Polygon (402 with a free key). Not an RPC node: only explorer-history.ts uses it.
 *
 * Until 2026-12-05 every extra provider had the same cap of 50,000 requests a day, which was too high for NodeReal,
 * Ankr and Infura (their plans ran out early) and too low for dRPC and Chainstack (about half went unused).
 *
 * A monthly plan is spread like Alchemy's (alchemy-budget.ts): what is left of the month, with a 10% margin, over the
 * days left, at most twice a normal day. Pure and unit-tested.
 */
import { MAX_DAY_FACTOR, MONTH_MARGIN, daysInMonth } from "./alchemy-budget";

export interface ProviderPlan {
  /** Name shown on the admin page, e.g. "credits". */
  unit: "CU" | "credits" | "request units" | "requests";
  /** "month": `amount` per calendar month (spread over the days); "day": `amount` per UTC day. */
  period: "month" | "day";
  amount: number;
  /** Units one request costs: by method, else `defaultCost`. */
  costs: Readonly<Record<string, number>>;
  defaultCost: number;
  /** The plan's per-second limit in its units (null: none published). CRYPY stays below it (provider-pace.ts). */
  perSecond: number | null;
  /** Where the numbers come from. */
  source: string;
}

/** Keys are host labels as `providerLabel` gives them ("ankr.com"). */
export const PROVIDER_PLANS: Readonly<Record<string, ProviderPlan>> = {
  "nodereal.io": {
    unit: "CU",
    period: "month",
    amount: 10_000_000,
    costs: { eth_call: 20, eth_getLogs: 50, eth_getBalance: 15, eth_blockNumber: 5, eth_getCode: 15, eth_chainId: 0 },
    defaultCost: 20,
    perSecond: 150,
    source: "https://docs.nodereal.io/docs/pricing-plan",
  },
  "ankr.com": {
    unit: "credits",
    period: "month",
    amount: 200_000_000,
    costs: {
      ankr_getAccountBalance: 700,
      ankr_getTransactionsByAddress: 700,
      ankr_getTokenTransfers: 700,
      ankr_getNftTransfers: 700,
    },
    defaultCost: 200,
    // About 30 requests a second (1,800 a minute) × 200 credits.
    perSecond: 6_000,
    source: "https://www.ankr.com/docs/rpc-service/service-plans/",
  },
  "infura.io": {
    unit: "credits",
    period: "day",
    amount: 3_000_000,
    costs: { eth_call: 80, eth_getLogs: 255, eth_getFilterLogs: 255, eth_chainId: 0 },
    defaultCost: 80,
    perSecond: 500,
    source: "https://docs.infura.io/get-started/pricing/credit-cost/",
  },
  "drpc.live": {
    unit: "CU",
    period: "month",
    amount: 50_000_000,
    costs: {},
    defaultCost: 20,
    perSecond: null,
    source: "https://docs.drpc.org/pricing/requests",
  },
  "chainstack.com": {
    unit: "request units",
    period: "month",
    amount: 3_000_000,
    costs: {},
    defaultCost: 1,
    perSecond: 25,
    source: "https://docs.chainstack.com/docs/rps-plan-limits",
  },
  "blockscout.com": {
    unit: "credits",
    period: "day",
    amount: 100_000,
    costs: {},
    defaultCost: 20,
    perSecond: 5,
    source: "https://docs.blockscout.com/devs/pro-api",
  },
};

/** Units this request costs on that plan. */
export function planCost(plan: ProviderPlan, method: string): number {
  return plan.costs[method] ?? plan.defaultCost;
}

/**
 * Today's limit in the plan's units. `usedEarlierThisMonth` = units spent before today this month (null: not known
 * yet, then a normal day is used). Daily plans keep a 10% margin too (the owner's PC may share the key).
 */
export function planLimitToday(plan: ProviderPlan, usedEarlierThisMonth: number | null, now: number): number {
  if (plan.period === "day") return Math.floor(plan.amount * MONTH_MARGIN);
  const days = daysInMonth(now);
  const normalDay = Math.floor(plan.amount / days);
  if (usedEarlierThisMonth === null) return Math.floor(normalDay * MONTH_MARGIN);
  const daysLeft = days - new Date(now).getUTCDate() + 1;
  const spread = Math.floor((plan.amount * MONTH_MARGIN - usedEarlierThisMonth) / daysLeft);
  return Math.max(0, Math.min(normalDay * MAX_DAY_FACTOR, spread));
}
