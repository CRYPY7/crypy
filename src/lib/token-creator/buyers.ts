import { POWER_SEVERITY, TAX_HIGH, TAX_NOISE, TEMPLATE_OWNER_POWERS, taxSeverity } from "@/lib/security/evaluate";
import { templateFinding } from "@/lib/security/template";
import type { OwnerPower, Severity, TemplateFacts } from "@/lib/security/types";
import type { TokenForm } from "./form";
import { LIMITS, cleanWhole, percentToBps } from "./form";

/**
 * "What buyers will see": how CRYPY's token scanner (src/lib/security/evaluate.ts) will describe a token made from
 * this form once it is created. A token from CRYPY's factory with the template's code is a confirmed CRYPY template,
 * so this uses the scanner's own template rule (lib/security/template.ts) on the values the form will set, plus the
 * scanner's tax bands and power levels. The powers come from the scanner's source analysis of the template (worked
 * out on the server, so a template change shows up here by itself). Only the checks the form decides are listed:
 * liquidity and holders depend on what happens after creation. No overall verdict, and never a "safe" one.
 */
export interface BuyerCheck {
  /** Scanner check id: buyTax, sellTax, transferTax, buy, owner or power.<power>. */
  id: string;
  /** null = passed. */
  severity: Severity | null;
  /** Values for the scanner's title, e.g. { tax: "5%" }. */
  values?: Record<string, string>;
  /** Shown only until trading opens. */
  untilOpen?: boolean;
  /** The scanner's wording for confirmed CRYPY templates: checks.template.<power> or checks.buy.templateClosed. */
  template?: boolean;
  /** No owner: nobody can ever use this owner-only setting (checks.templateOwnerless.<power>). */
  ownerless?: boolean;
}

const pct = (bps: number) => `${(Math.round(bps) / 100).toString()}%`;

/** The settings a token made from this form starts with, in the shape the scanner reads from a template token. */
export function templateFactsOf(form: TokenForm): TemplateFacts {
  const unit = 10n ** BigInt(form.decimals);
  const initial = BigInt(cleanWhole(form.supply) ?? "0") * unit;
  const cap = form.supplyType === "capped" ? BigInt(cleanWhole(form.cap) ?? "0") * unit : initial;
  const limit = (value: string) => {
    const bps = value.trim() === "" ? null : percentToBps(value);
    return bps === null || bps >= 10_000 ? null : ((initial * BigInt(bps)) / 10_000n).toString();
  };
  return {
    kind: form.kind,
    cap: (cap > initial ? cap : initial).toString(),
    totalMinted: initial.toString(),
    tax:
      form.kind === "tax"
        ? {
            buyBps: percentToBps(form.buyTax) ?? 0,
            sellBps: percentToBps(form.sellTax) ?? 0,
            transferBps: percentToBps(form.transferTax) ?? 0,
            maxBuyBps: LIMITS.maxBuyTaxBps,
            maxSellBps: LIMITS.maxSellTaxBps,
            maxTransferBps: LIMITS.maxTransferTaxBps,
            maxTx: limit(form.maxTx),
            maxWallet: limit(form.maxWallet),
            cooldown: Number(form.cooldown.trim() || "0") || 0,
            maxCooldown: LIMITS.maxCooldown,
            // No owner: the token is born with trading open.
            tradingOpen: form.owner === "none",
            autoOpenAt: 0,
          }
        : null,
  };
}

export function buyerChecks(form: TokenForm, templatePowers: readonly OwnerPower[]): BuyerCheck[] {
  const checks: BuyerCheck[] = [];
  const ownerActive = form.owner === "me";
  const tpl = templateFactsOf(form);

  // Trading: before trading opens, the scanner's test buy fails and it says why (a template whose trading is closed).
  if (form.kind === "tax" && ownerActive)
    checks.push({ id: "buy", severity: "medium", untilOpen: true, template: true });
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

  // Owner, and the owner-only functions the scanner finds in the template: with an owner, the template rule says
  // what each power is limited to; without one nobody can ever use them (the scanner's template rule: passed).
  checks.push({ id: "owner", severity: ownerActive ? "low" : null });
  for (const power of templatePowers) {
    const found = ownerActive ? templateFinding(power, tpl, form.decimals) : null;
    if (found)
      checks.push({
        id: `power.${power}`,
        severity: found.status === "pass" ? null : found.severity,
        values: Object.fromEntries(Object.entries(found.values).map(([k, v]) => [k, String(v)])),
        template: true,
      });
    else if (!ownerActive && TEMPLATE_OWNER_POWERS.has(power))
      checks.push({ id: `power.${power}`, severity: null, template: true, ownerless: true });
    else checks.push({ id: `power.${power}`, severity: ownerActive ? POWER_SEVERITY[power] : "low" });
  }

  const order = { critical: 0, high: 1, medium: 2, low: 3 } as Record<string, number>;
  return checks.sort((a, b) => (a.severity ? order[a.severity]! : 4) - (b.severity ? order[b.severity]! : 4));
}
