import { POWER_SEVERITY, TAX_HIGH, TAX_NOISE, taxSeverity } from "@/lib/security/evaluate";
import type { OwnerPower, Severity } from "@/lib/security/types";
import type { TokenForm } from "./form";
import { percentToBps } from "./form";

/**
 * "What buyers will see": how CRYPY's token scanner (src/lib/security/evaluate.ts) will describe a token made from
 * this form once its source is verified. It reuses the scanner's own thresholds and power levels, and the powers the
 * scanner's source analysis finds in the template (worked out on the server from the template's ABI and source, so a
 * template change shows up here by itself). Only the checks the form decides are listed: liquidity and holders depend
 * on what happens after creation. No overall verdict, and never a "safe" one.
 */
export interface BuyerCheck {
  /** Scanner check id: buyTax, sellTax, transferTax, buy, owner or power.<power>. */
  id: string;
  /** null = passed. */
  severity: Severity | null;
  /** Value for the scanner's title, e.g. { tax: "5%" }. */
  values?: Record<string, string>;
  /** Shown only until trading opens. */
  untilOpen?: boolean;
}

const pct = (bps: number) => `${(Math.round(bps) / 100).toString()}%`;

export function buyerChecks(form: TokenForm, templatePowers: readonly OwnerPower[]): BuyerCheck[] {
  const checks: BuyerCheck[] = [];
  const ownerActive = form.owner === "me";

  // Trading: the scanner's trade test. Before trading opens, its test buy fails.
  if (form.kind === "tax" && ownerActive) checks.push({ id: "buy", severity: "high", untilOpen: true });
  const taxes =
    form.kind === "tax"
      ? ([
          ["buyTax", form.buyTax],
          ["sellTax", form.sellTax],
          ["transferTax", form.transferTax],
        ] as const)
      : ([
          ["buyTax", "0"],
          ["sellTax", "0"],
        ] as const);
  for (const [id, value] of taxes) {
    const bps = percentToBps(value) ?? 0;
    const tax = bps / 10_000;
    const severity = id === "transferTax" && tax > TAX_NOISE && tax < TAX_HIGH ? ("medium" as const) : taxSeverity(tax);
    checks.push({ id, severity, values: { tax: pct(bps) } });
  }

  // Owner, and the owner-only functions the scanner finds in the template.
  checks.push({ id: "owner", severity: ownerActive ? "low" : null });
  for (const power of templatePowers)
    checks.push({ id: `power.${power}`, severity: ownerActive ? POWER_SEVERITY[power] : "low" });

  const order = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  return checks.sort((a, b) => (a.severity ? order[a.severity]! : 3) - (b.severity ? order[b.severity]! : 3));
}
