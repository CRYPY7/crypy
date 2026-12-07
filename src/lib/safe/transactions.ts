import { sanitizeTokenText } from "@/lib/chains/sanitize";

/**
 * Safe multisig transactions (Pro, plan of 2026-12-05) as listed by Safe's own Transaction Service: queued ones the
 * owners are still signing, and the latest executed ones. The service's answer is untrusted input: every field is
 * checked and anything malformed is dropped, never shown.
 */
export interface SafeTx {
  /** The Safe transaction's own hash (what the owners sign). */
  safeTxHash: string;
  nonce: string;
  /** Lower case. */
  to: string;
  /** Coin value in wei, as a decimal string. */
  value: string;
  /** The decoded function name when the service could decode it (plain text, at most 64 characters). */
  method: string | null;
  /** Delegate call: runs the target's code with the Safe's own permissions. */
  delegateCall: boolean;
  confirmations: number;
  confirmationsRequired: number;
  executed: boolean;
  /** null while queued; false when it ran and failed. */
  successful: boolean | null;
  /** The on-chain transaction that executed it. */
  transactionHash: string | null;
  /** Milliseconds since 1970 (UTC). */
  submittedAt: number | null;
  executedAt: number | null;
}

export interface SafeTxReport {
  chain: string;
  /** Queued transactions whose nonce is still ahead (oldest first): what the owners may sign next. */
  pending: SafeTx[];
  /** Latest executed transactions (newest first). */
  recent: SafeTx[];
  /** More queued or executed transactions exist than were read. */
  more: boolean;
  checkedAt: number;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const DIGITS = /^\d{1,78}$/;

const time = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

const count = (value: unknown, max = 1_000): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max ? value : null;

/** One entry of the service's `results`; null when anything needed is missing or malformed. */
export function parseSafeTx(raw: unknown): SafeTx | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const nonce = typeof r.nonce === "number" ? String(r.nonce) : typeof r.nonce === "string" ? r.nonce : "";
  if (!DIGITS.test(nonce)) return null;
  if (typeof r.safeTxHash !== "string" || !HASH.test(r.safeTxHash)) return null;
  if (typeof r.to !== "string" || !ADDRESS.test(r.to)) return null;
  const value = typeof r.value === "string" && DIGITS.test(r.value) ? r.value : null;
  if (value === null) return null;
  const required = count(r.confirmationsRequired);
  if (required === null) return null;
  const confirmations = Array.isArray(r.confirmations) ? Math.min(r.confirmations.length, 1_000) : 0;
  const executed = r.isExecuted === true;
  const decoded = r.dataDecoded && typeof r.dataDecoded === "object" ? (r.dataDecoded as { method?: unknown }) : null;
  const method =
    decoded && typeof decoded.method === "string" && /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(decoded.method)
      ? sanitizeTokenText(decoded.method, 64)
      : null;
  const txHash = typeof r.transactionHash === "string" && HASH.test(r.transactionHash) ? r.transactionHash : null;
  return {
    safeTxHash: r.safeTxHash.toLowerCase(),
    nonce,
    to: r.to.toLowerCase(),
    value,
    method: method || null,
    delegateCall: r.operation === 1,
    confirmations,
    confirmationsRequired: required,
    executed,
    successful: executed ? r.isSuccessful === true : null,
    transactionHash: executed ? (txHash?.toLowerCase() ?? null) : null,
    submittedAt: time(r.submissionDate),
    executedAt: executed ? time(r.executionDate) : null,
  };
}

/** The service's page (`{ count, next, results }`); null when it isn't one. */
export function parseSafeTxPage(raw: unknown): { items: SafeTx[]; more: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.results)) return null;
  const items = r.results
    .slice(0, 50)
    .map(parseSafeTx)
    .filter((t): t is SafeTx => t !== null);
  return { items, more: typeof r.next === "string" && r.next.length > 0 };
}

/**
 * Queued transactions that can still run: nonce at or above the Safe's current nonce (lower ones were replaced by a
 * transaction with the same nonce, and can never execute). Oldest first; one entry per nonce is kept in order, as
 * alternatives for the same nonce are all shown.
 */
export function stillPending(items: readonly SafeTx[], safeNonce: string): SafeTx[] {
  if (!DIGITS.test(safeNonce)) return [];
  const current = BigInt(safeNonce);
  return items
    .filter((t) => !t.executed && BigInt(t.nonce) >= current)
    .sort((a, b) => (BigInt(a.nonce) < BigInt(b.nonce) ? -1 : BigInt(a.nonce) > BigInt(b.nonce) ? 1 : 0));
}
