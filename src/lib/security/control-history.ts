/**
 * Contract owner and upgrade history (F-063). Pure and chain-agnostic: the adapter supplies a reader for a value at a
 * past block, and `changePoints` finds where the value changed by halving the range. Free nodes refuse wide event
 * searches, so state at past blocks is what can be read at no cost; the event at each change's block is read after.
 */

export type ControlKind = "owner" | "implementation" | "admin";

export interface ControlChange {
  kind: ControlKind;
  block: number;
  /** Unix seconds; null when the block's time couldn't be read. */
  time: number | null;
  /** Lower-case addresses; null = no value (before the contract existed, or not set). */
  from: string | null;
  to: string | null;
  /** Found from an event alone (no archive node): the earlier value isn't known. */
  fromUnknown?: boolean;
  /** The transaction that emitted the matching event, when one was found in that block. */
  tx: string | null;
  event: "OwnershipTransferred" | "Upgraded" | "AdminChanged" | null;
}

export interface ControlHistory {
  chain: string;
  address: string;
  block: number;
  checkedAt: number;
  current: Record<ControlKind, string | null>;
  /** Newest first. */
  changes: ControlChange[];
  /**
   * full: every value traced back to the contract's creation; partial: older changes not read (limits);
   * recent: no archive node, only the last `recentBlocks` blocks' events were searched; none: nothing to trace.
   */
  coverage: "full" | "partial" | "recent" | "none";
  recentBlocks?: number;
}

export const MAX_CHANGES = 5;
/** Reads per value (about 27 per change on BNB Chain's ~137M blocks). */
export const READ_BUDGET = 150;

export type Reader = (block: bigint) => Promise<string | null>;

/**
 * Changes of a value, newest first, from `head` back to block 0 (where every value is taken as null: no contract).
 * Each step keeps `read(hi) === value` and `read(lo) !== value`, so every result is a real change at `block`
 * (`from` at block − 1, `to` at block). A change later undone between two readings can be missed. Reader errors
 * propagate; `complete` is false when the limits (reads, changes, `stop()`) stopped the search before the value's first setting.
 */
export async function changePoints(
  read: Reader,
  head: bigint,
  current: string | null,
  limits: { maxChanges?: number; budget?: number; stop?: () => boolean } = {},
): Promise<{ changes: { block: bigint; from: string | null; to: string | null }[]; complete: boolean }> {
  const maxChanges = limits.maxChanges ?? MAX_CHANGES;
  let budget = limits.budget ?? READ_BUDGET;
  const changes: { block: bigint; from: string | null; to: string | null }[] = [];
  let hi = head;
  let value = current;
  while (value !== null) {
    if (changes.length >= maxChanges) return { changes, complete: false };
    let lo = 0n;
    let loValue: string | null = null;
    while (hi - lo > 1n) {
      if (budget-- <= 0 || limits.stop?.()) return { changes, complete: false };
      const mid = (lo + hi) / 2n;
      const v = await read(mid);
      if (v === value) hi = mid;
      else {
        lo = mid;
        loValue = v;
      }
    }
    changes.push({ block: hi, from: loValue, to: value });
    hi = lo;
    value = loValue;
  }
  return { changes, complete: true };
}

const ZERO = "0x0000000000000000000000000000000000000000";
const BURN = new Set([ZERO, "0x000000000000000000000000000000000000dead"]);
export const isBurnAddress = (a: string | null) => a !== null && BURN.has(a.toLowerCase());

/** What a change means, for its label. */
export function changeLabel(
  c: Pick<ControlChange, "kind" | "from" | "to" | "fromUnknown">,
): "created" | "transferred" | "renounced" | "upgraded" | "adminChanged" | "removed" {
  if (c.to === null) return "removed";
  if (c.kind === "owner" && isBurnAddress(c.to)) return "renounced";
  // No earlier value (or the zero address an Ownable constructor emits as the previous owner): set for the first time.
  if (!c.fromUnknown && (c.from === null || c.from === ZERO)) return "created";
  if (c.kind === "owner") return "transferred";
  return c.kind === "implementation" ? "upgraded" : "adminChanged";
}

export const RECENT_DAYS = 30;

/** Changes in the last 30 days other than the contract's creation: worth a look (heuristic). */
export function recentChanges(history: Pick<ControlHistory, "changes">, nowSeconds: number): ControlChange[] {
  return history.changes.filter(
    (c) => changeLabel(c) !== "created" && c.time !== null && nowSeconds - c.time <= RECENT_DAYS * 86_400,
  );
}
