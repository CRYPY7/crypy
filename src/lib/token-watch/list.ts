/**
 * Token watchlist kept in this browser (F-221): no account, nothing stored on the server. Pure helpers for the
 * saved list, so tests can check what a damaged or hostile localStorage value turns into.
 */
export const TOKEN_WATCH_KEY = "crypy:token-watch";
/** The most any plan keeps (Pro); each plan's own limit is `tokenWatchItems` (owner decision 2026-12-05). */
export const TOKEN_WATCH_MAX = 100;

export interface WatchedToken {
  chain: string;
  /** Lower case. */
  address: string;
  /** As shown when it was starred (refreshed from the chain when the list loads). */
  symbol: string;
  addedAt: number;
}

const ADDRESS = /^0x[0-9a-f]{40}$/;
const CHAIN = /^[a-z0-9-]{1,32}$/;

/** A stored value → a clean list (unknown shapes dropped, duplicates removed, at most TOKEN_WATCH_MAX). */
export function parseWatched(raw: string | null): WatchedToken[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: WatchedToken[] = [];
  const seen = new Set<string>();
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const x = item as Record<string, unknown>;
    const chain = typeof x.chain === "string" ? x.chain : "";
    const address = typeof x.address === "string" ? x.address.toLowerCase() : "";
    if (!CHAIN.test(chain) || !ADDRESS.test(address)) continue;
    const key = `${chain}:${address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      chain,
      address,
      symbol: typeof x.symbol === "string" ? x.symbol.replace(/[^\p{L}\p{N} ._$-]/gu, "").slice(0, 16) : "",
      addedAt: typeof x.addedAt === "number" && Number.isFinite(x.addedAt) ? x.addedAt : 0,
    });
    if (out.length >= TOKEN_WATCH_MAX) break;
  }
  return out;
}

export function isWatched(list: readonly WatchedToken[], chain: string, address: string): boolean {
  const a = address.toLowerCase();
  return list.some((t) => t.chain === chain && t.address === a);
}

/** Adds (newest first) or removes a token; adding to a full list (`max`: the plan's limit) returns it unchanged with `full`. */
export function toggleWatched(
  list: readonly WatchedToken[],
  token: Omit<WatchedToken, "addedAt">,
  now: number,
  max: number = TOKEN_WATCH_MAX,
): { list: WatchedToken[]; full: boolean } {
  const a = token.address.toLowerCase();
  if (isWatched(list, token.chain, a))
    return { list: list.filter((t) => !(t.chain === token.chain && t.address === a)), full: false };
  if (list.length >= Math.min(max, TOKEN_WATCH_MAX)) return { list: [...list], full: true };
  return { list: [{ ...token, address: a, addedAt: now }, ...list], full: false };
}

/** Price change from `before` to `now` as a fraction; null when either is missing or zero. */
export function change(now: number | null, before: number | null): number | null {
  if (now === null || before === null || before <= 0 || now < 0) return null;
  return now / before - 1;
}
