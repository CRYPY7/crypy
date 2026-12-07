/**
 * Counterparties and contract usage (F-013, F-012): who a wallet deals with most, and which known apps and contracts
 * it uses, worked out from the transfers the Activity tab already read (no extra provider calls). Pure and
 * browser-safe; the page adds labels from CRYPY's own lists. Labels are heuristics, never verdicts.
 */
import type { Transfer } from "./types";

export type CounterpartyLabel =
  { kind: "exchange"; name: string } | { kind: "contract"; name: string; type: string } | { kind: "flagged" };

export interface Counterparty {
  chain: string;
  /** Lower-case address. */
  address: string;
  /** Transactions in which the wallet sent to / received from this address. */
  sent: number;
  received: number;
  /** Newest of those transactions (unix seconds; null when unknown). */
  last: number | null;
  label: CounterpartyLabel | null;
}

export interface AppUse {
  chain: string;
  address: string;
  name: string;
  type: string;
  /** Transactions with this contract in the loaded history. */
  transactions: number;
  last: number | null;
}

/** Shown to free plans; Pro sees up to `MAX_COUNTERPARTIES`. */
export const FREE_COUNTERPARTIES = 3;
export const MAX_COUNTERPARTIES = 20;

const isAddress = (a: string) => /^0x[0-9a-f]{40}$/.test(a) && BigInt(a) !== 0n;

/**
 * Counterparties ranked by how many transactions the wallet had with them (sent and received together), then by the
 * newest. Spam (`hidden` token contracts and zero amounts) is left out: airdropped junk would otherwise lead the list.
 */
export function counterparties(
  owner: string,
  transfers: readonly Transfer[],
  labelOf: (chain: string, address: string) => CounterpartyLabel | null,
  hidden: ReadonlySet<string> = new Set(),
): Counterparty[] {
  const me = owner.toLowerCase();
  const found = new Map<string, Counterparty & { hashes: { sent: Set<string>; received: Set<string> } }>();
  for (const t of transfers) {
    if (t.direction === "self") continue;
    if (t.amount === "0" || (t.asset.address && hidden.has(t.asset.address.toLowerCase()))) continue;
    const other = (t.direction === "out" ? t.to : t.from).toLowerCase();
    if (!isAddress(other) || other === me) continue;
    const key = `${t.chain}:${other}`;
    let entry = found.get(key);
    if (!entry) {
      entry = {
        chain: t.chain,
        address: other,
        sent: 0,
        received: 0,
        last: null,
        label: labelOf(t.chain, other),
        hashes: { sent: new Set(), received: new Set() },
      };
      found.set(key, entry);
    }
    const side = t.direction === "out" ? entry.hashes.sent : entry.hashes.received;
    side.add(t.hash);
    entry.sent = entry.hashes.sent.size;
    entry.received = entry.hashes.received.size;
    if (t.time !== null && (entry.last === null || t.time > entry.last)) entry.last = t.time;
  }
  return [...found.values()]
    .map(({ chain, address, sent, received, last, label }) => ({ chain, address, sent, received, last, label }))
    .sort((a, b) => b.sent + b.received - (a.sent + a.received) || (b.last ?? 0) - (a.last ?? 0));
}

/** Known apps and contracts among the counterparties (routers, aggregators, wrapped coins, …), most used first. */
export function appsUsed(list: readonly Counterparty[]): AppUse[] {
  return list.flatMap((c) =>
    c.label?.kind === "contract"
      ? [
          {
            chain: c.chain,
            address: c.address,
            name: c.label.name,
            type: c.label.type,
            transactions: c.sent + c.received,
            last: c.last,
          },
        ]
      : [],
  );
}
