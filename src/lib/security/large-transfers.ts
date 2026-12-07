/**
 * Large transfers (F-125): the biggest of a token's newest transfers, with who sent and received them. Pure and
 * browser-safe; the server reads the transfers and adds labels from CRYPY's own lists. Third-party data is untrusted:
 * every field is checked before use, and amounts stay BigInt strings.
 */
import type { HolderLabel } from "@/lib/holder-snapshot/replay";

export interface TokenTransferRow {
  block: number;
  /** Unix seconds; null when unknown. */
  time: number | null;
  /** Lower-case addresses. */
  from: string;
  to: string;
  /** Raw amount as a decimal string. */
  amount: string;
  tx: string;
}

export interface PartyLabel {
  label: HolderLabel;
  name: string | null;
}

export interface LargeTransfers {
  chain: string;
  address: string;
  checkedAt: number;
  /** How many of the newest transfers were looked through. */
  scanned: number;
  /** "pages": the newest `scanned` transfers from the transfer index; "recent": the last `recentBlocks` blocks. */
  coverage: "pages" | "recent";
  recentBlocks?: number;
  /** Largest first, at most `MAX_LARGE_TRANSFERS`. */
  transfers: TokenTransferRow[];
  /** Labels for senders and receivers, by lower-case address. */
  labels: Record<string, PartyLabel>;
}

/** Transfers read per page from the transfer index (one Alchemy call each). */
export const LARGE_TRANSFER_PAGE = 1_000;
export const MAX_LARGE_TRANSFERS = 20;
/** Rows shown to free plans; Pro sees `MAX_LARGE_TRANSFERS` from more pages. */
export const FREE_LARGE_TRANSFERS = 5;

/** Pages read for a plan that shows `shown` rows: one for free plans, three for Pro. */
export function largeTransferPages(shown: number): 1 | 3 {
  return shown > FREE_LARGE_TRANSFERS ? 3 : 1;
}

const ADDRESS = /^0x[0-9a-f]{40}$/;
const ZERO = "0x0000000000000000000000000000000000000000";

/** One Alchemy transfer → a row, or null when malformed, zero, or not this token's. Exported for tests. */
export function parseTokenTransfer(raw: unknown, token: string): TokenTransferRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    hash?: unknown;
    blockNum?: unknown;
    from?: unknown;
    to?: unknown;
    rawContract?: { address?: unknown; value?: unknown };
    metadata?: { blockTimestamp?: unknown };
  };
  const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");
  const [from, to, contract, hash] = [lower(r.from), lower(r.to), lower(r.rawContract?.address), lower(r.hash)];
  if (contract !== token.toLowerCase() || !ADDRESS.test(from) || !ADDRESS.test(to)) return null;
  if (!/^0x[0-9a-f]{64}$/.test(hash)) return null;
  const value = r.rawContract?.value;
  const blockNum = r.blockNum;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  if (typeof blockNum !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(blockNum)) return null;
  const amount = BigInt(value);
  if (amount === 0n) return null;
  const parsed = typeof r.metadata?.blockTimestamp === "string" ? Date.parse(r.metadata.blockTimestamp) : NaN;
  return {
    block: Number(BigInt(blockNum)),
    time: Number.isNaN(parsed) ? null : Math.floor(parsed / 1000),
    from,
    to,
    amount: amount.toString(),
    tx: hash,
  };
}

/** Mints and burns are shown elsewhere (the mints card); here only transfers between two addresses count. */
export function isMove(row: Pick<TokenTransferRow, "from" | "to">): boolean {
  return row.from !== ZERO && row.to !== ZERO && row.from !== row.to;
}

/** The largest moves, biggest first (ties: newest first), at most `max`. */
export function largestTransfers(rows: readonly TokenTransferRow[], max = MAX_LARGE_TRANSFERS): TokenTransferRow[] {
  return rows
    .filter(isMove)
    .sort((a, b) => {
      const d = BigInt(b.amount) - BigInt(a.amount);
      return d > 0n ? 1 : d < 0n ? -1 : b.block - a.block;
    })
    .slice(0, max);
}

/** USD value from a price per whole token, or null. */
export function usdValue(amount: string, decimals: number, price: number | null): number | null {
  if (price === null || !Number.isFinite(price) || price <= 0) return null;
  const whole = Number(BigInt(amount) / 10n ** BigInt(Math.max(0, decimals - 6))) / 10 ** Math.min(decimals, 6);
  const value = whole * price;
  return Number.isFinite(value) ? value : null;
}
