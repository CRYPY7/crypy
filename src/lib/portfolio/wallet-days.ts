/**
 * Portfolio history speed (task 6): a wallet's saved balances at a past day's close, and what is still missing. Pure;
 * the database part is server/services/wallet-days.ts. Past days never change, so a token read once for a day is
 * never read again; a request that follows more tokens reads only the new ones for that day.
 */
export const NATIVE_KEY = "native";

export interface SavedDay {
  /** Tokens read that day ("native" for the coin). */
  checked: ReadonlySet<string>;
  /** Non-zero balances that day. */
  balances: ReadonlyMap<string, bigint>;
}

/** The tokens (and the coin) still to read for a day; everything when nothing is saved. */
export function missingForDay(
  saved: SavedDay | undefined,
  tokens: readonly string[],
): {
  tokens: string[];
  native: boolean;
} {
  if (!saved) return { tokens: [...tokens], native: true };
  return { tokens: tokens.filter((t) => !saved.checked.has(t)), native: !saved.checked.has(NATIVE_KEY) };
}

/** A saved day plus what was just read (`read` lists what was asked, so zero balances count as checked too). */
export function mergeDay(
  saved: SavedDay | undefined,
  read: { tokens: readonly string[]; native: boolean },
  fresh: { native: bigint | null; tokens: ReadonlyMap<string, bigint> },
): SavedDay {
  const checked = new Set(saved?.checked ?? []);
  const balances = new Map(saved?.balances ?? []);
  for (const t of read.tokens) {
    checked.add(t);
    const raw = fresh.tokens.get(t);
    if (raw !== undefined && raw > 0n) balances.set(t, raw);
  }
  // The coin only counts as read when the node answered for it.
  if (read.native && fresh.native !== null) {
    checked.add(NATIVE_KEY);
    if (fresh.native > 0n) balances.set(NATIVE_KEY, fresh.native);
  }
  return { checked, balances };
}

export function encodeDay(day: SavedDay): { checked: string; balances: string } {
  return {
    checked: JSON.stringify([...day.checked].sort()),
    balances: JSON.stringify(Object.fromEntries([...day.balances].map(([k, v]) => [k, v.toString()]))),
  };
}

export function decodeDay(row: { checked: string; balances: string }): SavedDay | null {
  try {
    const checked = JSON.parse(row.checked) as unknown;
    const balances = JSON.parse(row.balances) as unknown;
    if (!Array.isArray(checked) || typeof balances !== "object" || balances === null) return null;
    const map = new Map<string, bigint>();
    for (const [k, v] of Object.entries(balances as Record<string, unknown>))
      if (typeof v === "string" && /^\d+$/.test(v)) map.set(k, BigInt(v));
    return { checked: new Set(checked.filter((t): t is string => typeof t === "string")), balances: map };
  } catch {
    return null;
  }
}
