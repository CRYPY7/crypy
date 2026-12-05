/**
 * Precise owner findings for a CONFIRMED CRYPY Token Creator template (see TemplateFacts). Pure and shared: the
 * token scanner (evaluate.ts) and the create page's "What buyers will see" preview use this same rule.
 *
 * The template's code puts hard limits on every owner power (taxes only go down, limits only loosen, the cooldown
 * only shortens, trading opens once and never closes, minting stops at a cap fixed at deploy). These findings say
 * what the limit is and what the token's state is now. They stay owner-power findings at honest levels: shown while
 * an owner exists (the caller applies them only then), never removed, never a "safe" verdict.
 */
import { formatAmount } from "@/lib/format/amount";
import type { OwnerPower, Severity, TemplateFacts } from "./types";

export interface TemplateFinding {
  status: "risk" | "pass";
  /** Before the contract-owner step-down the scanner applies to every owner power. */
  severity: Severity | null;
  values: Record<string, string | number>;
}

const pctOfBps = (bps: number) => `${(Math.round(bps) / 100).toString()}%`;
const amount = (raw: string, decimals: number) => formatAmount(raw, decimals, "en", 0);

/**
 * The finding for one owner power of a confirmed template, or null when the template doesn't explain that power
 * (the scanner then keeps its general finding).
 */
export function templateFinding(power: OwnerPower, tpl: TemplateFacts, decimals: number): TemplateFinding | null {
  const base = { template: tpl.kind };
  if (power === "mint") {
    const left = BigInt(tpl.cap) - BigInt(tpl.totalMinted);
    // Bounded new supply (the cap is at most twice the starting supply): a warning, not a high risk.
    if (left > 0n)
      return {
        status: "risk",
        severity: "medium",
        values: { ...base, left: amount(left.toString(), decimals), cap: amount(tpl.cap, decimals) },
      };
    return { status: "pass", severity: null, values: { ...base, cap: amount(tpl.cap, decimals) } };
  }
  const tax = tpl.tax;
  if (!tax) return null;
  switch (power) {
    // A setting that is off now can never be switched on in this code: a passed check.
    case "fees":
      if (tax.buyBps + tax.sellBps + tax.transferBps === 0)
        return { status: "pass", severity: null, values: { ...base } };
      return {
        status: "risk",
        severity: "low",
        values: {
          ...base,
          buy: pctOfBps(tax.buyBps),
          sell: pctOfBps(tax.sellBps),
          transfer: pctOfBps(tax.transferBps),
          maxBuy: pctOfBps(tax.maxBuyBps),
          maxSell: pctOfBps(tax.maxSellBps),
          maxTransfer: pctOfBps(tax.maxTransferBps),
        },
      };
    case "limits":
      if (tax.maxTx === null && tax.maxWallet === null) return { status: "pass", severity: null, values: { ...base } };
      return {
        status: "risk",
        severity: "low",
        values: {
          ...base,
          maxTx: tax.maxTx === null ? "none" : amount(tax.maxTx, decimals),
          maxWallet: tax.maxWallet === null ? "none" : amount(tax.maxWallet, decimals),
        },
      };
    case "cooldown":
      if (tax.cooldown === 0) return { status: "pass", severity: null, values: { ...base, max: tax.maxCooldown } };
      return { status: "risk", severity: "low", values: { ...base, seconds: tax.cooldown, max: tax.maxCooldown } };
    case "pause":
      return tax.tradingOpen
        ? { status: "pass", severity: null, values: { ...base } }
        : { status: "risk", severity: "low", values: { ...base, date: tax.autoOpenAt } };
    default:
      return null;
  }
}
