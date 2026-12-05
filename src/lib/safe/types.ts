/**
 * Safe (Gnosis Safe) multisig wallet facts (F-166), read from the contract itself: who signs, how many must agree,
 * and what else can act for it (modules) or check its transactions (guard).
 */
export interface SafeInfo {
  chain: string;
  /** Lower case. */
  address: string;
  checkedAt: number;
  /** The contract's VERSION(), e.g. "1.3.0". */
  version: string;
  threshold: number;
  /** Lower case, in the Safe's own order. */
  owners: string[];
  /** Transactions executed so far (the next one uses this number). */
  nonce: string;
  /** Enabled modules (lower case): each can move funds without the owners' signatures. */
  modules: string[];
  /** More modules exist than were read. */
  modulesMore: boolean;
  /** Transaction guard (lower case), null when none is set. */
  guard: string | null;
  /** Fallback handler (lower case), null when none is set. */
  fallbackHandler: string | null;
}

/** Safe's storage slots (keccak256 of these names, from the Safe contracts' GuardManager and FallbackManager). */
export const GUARD_SLOT = "0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8";
export const FALLBACK_HANDLER_SLOT = "0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5";
/** The start (and end) marker of Safe's linked lists of owners and modules. */
export const SENTINEL = "0x0000000000000000000000000000000000000001";
export const MODULES_READ = 10;

/** A 32-byte storage word → the address in its low 20 bytes; null for zero or anything malformed. */
export function addressFromSlot(word: string | null | undefined): string | null {
  if (!word || !/^0x[0-9a-fA-F]{1,64}$/.test(word)) return null;
  const hex = word.slice(2).padStart(64, "0");
  if (!/^0{24}/.test(hex)) return null;
  const address = `0x${hex.slice(24)}`.toLowerCase();
  return /^0x0{40}$/.test(address) ? null : address;
}

/** A Safe version string as the contract reports it ("1.3.0", "1.4.1"…); anything else is not a Safe. */
export function isSafeVersion(v: unknown): v is string {
  return typeof v === "string" && /^1\.\d{1,2}\.\d{1,2}(\+L2)?$/.test(v);
}
