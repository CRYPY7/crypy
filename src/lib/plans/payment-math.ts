/**
 * Payment amounts and what a received payment is worth (X-26). Pure and exact (BigInt); unit-tested.
 */
import { NATIVE_TOLERANCE } from "@/config/payments";
import type { Product } from "./plans";

/** A stablecoin amount for a price in cents: exact. */
export function stableAmount(cents: number, decimals: number): bigint {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error("cents");
  return decimals >= 2 ? BigInt(cents) * 10n ** BigInt(decimals - 2) : BigInt(Math.ceil(cents / 10 ** (2 - decimals)));
}

/**
 * The chain's own coin for a price in cents at `usd` per coin: rounded up, then up again to 6 significant digits so
 * the wallet shows a tidy number (the payer never pays less than the price).
 */
export function nativeAmount(cents: number, usd: number, decimals: number): bigint {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error("cents");
  if (!(usd > 0) || !Number.isFinite(usd)) throw new Error("price");
  // Price as an integer number of micro-cents per whole coin, so the division stays exact.
  const microCentsPerCoin = BigInt(Math.round(usd * 100 * 1e6));
  if (microCentsPerCoin <= 0n) throw new Error("price");
  const unit = 10n ** BigInt(decimals);
  const numerator = BigInt(cents) * 1_000_000n * unit;
  const raw = (numerator + microCentsPerCoin - 1n) / microCentsPerCoin;
  const digits = raw.toString().length;
  if (digits <= 6) return raw;
  const step = 10n ** BigInt(digits - 6);
  return ((raw + step - 1n) / step) * step;
}

/** Cents a received amount is worth (stablecoins 1:1; coins at `usd`). Rounded down. */
export function centsOf(raw: bigint, decimals: number, stable: boolean, usd = 1): number {
  const whole = Number(raw) / 10 ** decimals;
  return Math.floor(whole * (stable ? 1 : usd) * 100 + 1e-9);
}

export interface Credit {
  days: number;
  scans: number;
  /** The full product (not a share). */
  full: boolean;
}

/**
 * What a payment buys. In full when it arrived in time and covers the price (coins: within NATIVE_TOLERANCE, since
 * the price can move while paying). Otherwise its share by value, never more than the product, never lost.
 */
export function creditFor(
  product: Product,
  quoted: bigint,
  received: bigint,
  options: { stable: boolean; onTime: boolean; receivedCents: number },
): Credit {
  const days = product.proDays ?? 0;
  const scans = product.scanCredits ?? 0;
  const needed = options.stable ? quoted : (quoted * BigInt(Math.round((1 - NATIVE_TOLERANCE) * 10_000))) / 10_000n;
  if (options.onTime && received >= needed) return { days, scans, full: true };
  const share = Math.min(1, Math.max(0, options.receivedCents / product.cents));
  return { days: Math.floor(days * share), scans: Math.floor(scans * share), full: false };
}

/** New Pro end date: from the later of now and the current end. */
export function extendPlan(current: Date | null, days: number, now: Date = new Date()): Date {
  const from = current && current.getTime() > now.getTime() ? current : now;
  return new Date(from.getTime() + days * 86_400_000);
}
