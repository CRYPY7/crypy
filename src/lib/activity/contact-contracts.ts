/**
 * Unverified or very new contracts the wallet sent to (F-049 follow-up, 2026-12-07). Pure and browser-safe: picks
 * which contacts to check from the loaded history, then turns the server's facts into findings. Heuristic only:
 * unpublished code or a young contract is a reason to look closer, never proof, and no finding never means "safe".
 */
import type { Transfer } from "./types";

/** Contracts the server reads per page (Sourcify + an old-state age search each): Free, limited. */
export const MAX_CONTACT_CONTRACTS = 5;
/** Younger than this when the wallet last sent to it. */
export const NEW_CONTACT_DAYS = 30;

export interface ContactCandidate {
  chain: string;
  /** Lower case. */
  address: string;
  count: number;
  last: { hash: string; time: number | null; block: number };
}

/** Facts the server read for one contact (only contracts that aren't known pools or listed names come back). */
export interface ContactContractFacts {
  chain: string;
  address: string;
  /** Sourcify: true published and matching, false not found, null unknown. */
  verified: boolean | null;
  /** Unix seconds; null when the age couldn't be found. */
  createdAt: number | null;
}

export interface ContactFinding extends ContactCandidate {
  unverified: boolean;
  /** Days between creation and the latest transfer to it, when that is under NEW_CONTACT_DAYS. */
  newDays: number | null;
}

/**
 * Addresses the wallet sent something to, newest first, one per network and address; skips the wallet itself, the
 * zero address and addresses the caller excludes (listed names, known contracts, list matches already shown).
 */
export function contactCandidates(
  owner: string,
  transfers: readonly Transfer[],
  exclude: (chain: string, address: string) => boolean,
  max = MAX_CONTACT_CONTRACTS * 4,
): ContactCandidate[] {
  const me = owner.toLowerCase();
  const found = new Map<string, ContactCandidate>();
  for (const t of transfers) {
    if (t.direction !== "out" || t.from.toLowerCase() !== me) continue;
    const to = t.to.toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(to) || to === me || BigInt(to) === 0n || exclude(t.chain, to)) continue;
    const key = `${t.chain}:${to}`;
    const entry = found.get(key);
    if (entry) {
      entry.count++;
      if (t.block > entry.last.block) entry.last = { hash: t.hash, time: t.time, block: t.block };
      continue;
    }
    found.set(key, { chain: t.chain, address: to, count: 1, last: { hash: t.hash, time: t.time, block: t.block } });
  }
  return [...found.values()]
    .sort((a, b) => (b.last.time ?? 0) - (a.last.time ?? 0) || b.last.block - a.last.block)
    .slice(0, max);
}

export function contactFindings(
  candidates: readonly ContactCandidate[],
  facts: readonly ContactContractFacts[],
): ContactFinding[] {
  const byKey = new Map(facts.map((f) => [`${f.chain}:${f.address.toLowerCase()}`, f]));
  const out: ContactFinding[] = [];
  for (const c of candidates) {
    const f = byKey.get(`${c.chain}:${c.address}`);
    if (!f) continue;
    const at = c.last.time;
    const age = f.createdAt !== null && at !== null && at >= f.createdAt ? (at - f.createdAt) / 86_400 : null;
    const newDays = age !== null && age < NEW_CONTACT_DAYS ? Math.floor(age) : null;
    const unverified = f.verified === false;
    if (unverified || newDays !== null) out.push({ ...c, unverified, newDays });
  }
  return out;
}
