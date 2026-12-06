/**
 * The network helper under the Token Creator and Token Lock network cards: is the wallet on the chosen network, and
 * does it hold enough test coins? Pure functions, shared by the page and its tests.
 */

/** A decimal coin amount ("0.05") in the smallest unit; null for anything that isn't a plain decimal. */
export function coinToRaw(amount: string, decimals: number): bigint | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!m) return null;
  const fraction = (m[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt(m[1]!) * 10n ** BigInt(decimals) + BigInt(fraction || "0");
}

/**
 * Room left for the network fee on top of CRYPY's fee (10 %). Only for the "enough?" hint: the exact network fee is
 * estimated later, when the transaction is tested.
 */
const GAS_ROOM_PERCENT = 10n;

/** "low" when the balance can't cover the fee plus some room for the network fee; "unknown" without a fee. */
export function fundsState(balance: bigint, need: bigint | null): "enough" | "low" | "unknown" {
  if (need === null) return balance > 0n ? "unknown" : "low";
  return balance * 100n >= need * (100n + GAS_ROOM_PERCENT) ? "enough" : "low";
}

/** Faucet links must be plain https addresses (they come from config, but are checked like any other link). */
export function safeFaucetUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}
