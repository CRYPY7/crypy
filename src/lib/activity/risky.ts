/**
 * Risky contacts (F-049): addresses in a wallet's history that public drainer and scam lists name. Pure and
 * browser-safe; the server supplies the list matches (`addressFlags`) for the transfers it already read. A match is a
 * heuristic from an outside list: shown with its source, never turned into a verdict about the wallet, and the
 * absence of a match never means "safe".
 *
 * Kinds, most serious first:
 *  - sent-to: the wallet sent coins, tokens or NFTs to a listed address;
 *  - token: a token in the wallet's history whose contract is listed (often a scam airdrop);
 *  - received-from: a listed address sent something to the wallet.
 */
import type { Transfer } from "./types";

export type RiskyKind = "sent-to" | "token" | "received-from";
export type ListSource = "scamsniffer" | "crypy";

export interface RiskyContact {
  kind: RiskyKind;
  /** Lower-case address the list names. */
  address: string;
  chain: string;
  sources: ListSource[];
  /** Transfers in the loaded history involving it this way. */
  count: number;
  /** The newest of those transfers. */
  last: { hash: string; time: number | null; block: number };
  /** Token symbol (kind "token" only, as the token itself reports it; untrusted text, already sanitized). */
  symbol: string | null;
}

const RANK: Record<RiskyKind, number> = { "sent-to": 0, token: 1, "received-from": 2 };

/** Every address worth checking against the lists: counterparties and token contracts (lower case, unique). */
export function contactsToCheck(owner: string, transfers: readonly Transfer[], max = 500): string[] {
  const me = owner.toLowerCase();
  const out = new Set<string>();
  for (const t of transfers) {
    for (const a of [t.from, t.to, t.asset.address ?? ""]) {
      const key = a.toLowerCase();
      if (/^0x[0-9a-f]{40}$/.test(key) && key !== me && BigInt(key) !== 0n) out.add(key);
      if (out.size >= max) return [...out];
    }
  }
  return [...out];
}

export function riskyContacts(
  owner: string,
  transfers: readonly Transfer[],
  flagged: Readonly<Record<string, readonly ListSource[]>>,
): RiskyContact[] {
  const me = owner.toLowerCase();
  const found = new Map<string, RiskyContact>();
  const add = (kind: RiskyKind, address: string, t: Transfer, symbol: string | null) => {
    const sources = flagged[address];
    if (!sources?.length) return;
    const key = `${kind}:${t.chain}:${address}`;
    const entry = found.get(key);
    if (entry) {
      entry.count++;
      if (t.block > entry.last.block) entry.last = { hash: t.hash, time: t.time, block: t.block };
      return;
    }
    found.set(key, {
      kind,
      address,
      chain: t.chain,
      sources: [...sources],
      count: 1,
      last: { hash: t.hash, time: t.time, block: t.block },
      symbol,
    });
  };
  for (const t of transfers) {
    if (t.direction === "self") continue;
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    if (t.direction === "out" && from === me) add("sent-to", to, t, null);
    if (t.direction === "in" && to === me) add("received-from", from, t, null);
    const token = t.asset.address?.toLowerCase();
    if (token) add("token", token, t, t.asset.symbol || null);
  }
  return [...found.values()].sort(
    (a, b) => RANK[a.kind] - RANK[b.kind] || b.last.block - a.last.block || a.address.localeCompare(b.address),
  );
}
