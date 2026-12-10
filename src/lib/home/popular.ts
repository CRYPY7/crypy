import type { OutcomeTool } from "@/lib/outcomes/classify";
import type { ToolId } from "@/config/tools";

/** Which tool page each counted visitor request belongs to (visitor_outcomes uses API names). */
const OUTCOME_TO_TOOL: Partial<Record<OutcomeTool, ToolId>> = {
  balances: "balance-scanner",
  approvals: "approval-checker",
  "approval-history": "approval-checker",
  activity: "address-analyzer",
  "token-security": "token-security",
  "token-info": "token-security",
  "token-market": "token-security",
  transaction: "tx-checker",
  gas: "gas-tracker",
  "batch-balance": "batch-balance",
  "batch-ens": "batch-balance",
  "batch-discover": "batch-balance",
  portfolio: "portfolio",
  "portfolio-safety": "portfolio",
  "timestamp-block": "timestamp-block",
  "pool-lookup": "pool-lookup",
  "site-check": "site-checker",
  "contract-abi": "contract-reader",
  "contract-read": "contract-reader",
  "tx-preview": "tx-preview",
  "holder-snapshot": "holder-snapshot",
  "wallet-statement": "wallet-statement",
};

/** Shown until enough visits are counted (and to fill the row): the tools most people come for. */
export const POPULAR_FALLBACK: readonly ToolId[] = [
  "token-security",
  "approval-checker",
  "balance-scanner",
  "tx-checker",
  "site-checker",
  "portfolio",
  "gas-tracker",
  "contract-reader",
  "token-creator",
  "batch-balance",
];

/** Below this many counted requests in the period, usage says too little: the fixed list is used. */
export const MIN_COUNTED = 200;

/**
 * "Popular tools" on the homepage: the most used tools by counted visitor requests (no personal data: visitor_outcomes
 * holds counts per tool only), filled up with the fixed list. Only `available` tools (shown on the site) are listed.
 */
export function rankPopular(
  summaries: readonly { tool: string; total: number }[],
  available: ReadonlySet<string>,
  count = 8,
): ToolId[] {
  const totals = new Map<ToolId, number>();
  let counted = 0;
  for (const s of summaries) {
    const id = OUTCOME_TO_TOOL[s.tool as OutcomeTool];
    if (!id) continue;
    counted += s.total;
    totals.set(id, (totals.get(id) ?? 0) + s.total);
  }
  const used =
    counted >= MIN_COUNTED
      ? [...totals.entries()]
          .filter(([, total]) => total > 0)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id)
      : [];
  const out: ToolId[] = [];
  for (const id of [...used, ...POPULAR_FALLBACK]) {
    if (out.length >= count) break;
    if (available.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}
