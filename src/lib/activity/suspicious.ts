/**
 * Suspicious transfer rules (F-051, address poisoning and dust). Pure and browser-safe: the Activity tab, Portfolio
 * activity, the transaction page and the Watchlist checker all use these, on data they already read (no extra calls).
 *
 * Address poisoning: a scammer puts an address that starts and ends like one the person uses into their history (a
 * zero-value `transferFrom`, a tiny "dust" payment or a fake copy of a well-known token), hoping it gets copied next
 * time. Every finding here is a heuristic: it is labelled as such and never means the rest is safe.
 *
 * Kinds, strongest first:
 *  - sent-to-lookalike: the wallet really paid an address that imitates another one (a poisoning address, a saved
 *    address-book entry, one of the person's own wallets, or an address it dealt with earlier). Never hidden.
 *  - lookalike: a zero, dust or fake-token transfer with an address that imitates a known one.
 *  - fake-token: a token copying a well-known symbol (USDT, USDC…) from a contract that isn't the real one there.
 *  - zero-value: a transfer of 0 tokens that is not part of a real operation (anyone can make one appear).
 *  - dust: a tiny incoming amount (under DUST_USD) from a sender the wallet never really dealt with.
 */
import { batchAssets } from "@/config/batch-assets";
import { getChain } from "@/config/chains";
import { knownContract, knownContractsFor } from "@/config/known-contracts";
import type { Transfer } from "./types";

/** Below this many dollars a transfer counts as "dust". */
export const DUST_USD = 0.01;
/** Hex characters compared at each end (wallets usually show 4–6). */
export const ENDS = 4;

export type SuspicionKind = "sent-to-lookalike" | "lookalike" | "fake-token" | "zero-value" | "dust";
/** Where the imitated address comes from. */
export type ImitatedSource = "own" | "history" | "book";

export interface Suspicion {
  kind: SuspicionKind;
  /** The address being imitated (lower case), for the look-alike kinds. */
  imitates: string | null;
  source: ImitatedSource | null;
  /** For fake tokens: the real symbol copied. */
  copies: string | null;
  /** A poisoning attempt (can be hidden); false for a real payment to a look-alike, which is always shown. */
  attempt: boolean;
}

const RANK: Record<SuspicionKind, number> = {
  "sent-to-lookalike": 5,
  lookalike: 4,
  "fake-token": 3,
  "zero-value": 2,
  dust: 1,
};
export const suspicionRank = (s: Suspicion | null | undefined) => (s ? RANK[s.kind] : 0);

/** Same first and last ENDS hex characters, but a different address (case never matters). */
export function looksAlike(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(x) || !/^0x[0-9a-f]{40}$/.test(y) || x === y) return false;
  return x.slice(2, 2 + ENDS) === y.slice(2, 2 + ENDS) && x.slice(-ENDS) === y.slice(-ENDS);
}

// ---- Fake tokens ---------------------------------------------------------------------------------------------------

/** Letters from other scripts that look like Latin ones, and symbols used in place of letters. */
const CONFUSABLE: Record<string, string> = {
  А: "A",
  В: "B",
  С: "C",
  Е: "E",
  Н: "H",
  І: "I",
  Ј: "J",
  К: "K",
  М: "M",
  О: "O",
  Р: "P",
  Ѕ: "S",
  Т: "T",
  Х: "X",
  У: "Y",
  а: "A",
  в: "B",
  с: "C",
  е: "E",
  н: "H",
  і: "I",
  ј: "J",
  к: "K",
  м: "M",
  о: "O",
  р: "P",
  ѕ: "S",
  т: "T",
  х: "X",
  у: "Y",
  Α: "A",
  Β: "B",
  Ε: "E",
  Ζ: "Z",
  Η: "H",
  Ι: "I",
  Κ: "K",
  Μ: "M",
  Ν: "N",
  Ο: "O",
  Ρ: "P",
  Τ: "T",
  Υ: "Y",
  Χ: "X",
  ο: "O",
  ν: "V",
  "₮": "T",
  $: "S",
  "€": "E",
  Ꮪ: "S",
  Ꭰ: "D",
  Ꮯ: "C",
  Ꭲ: "T",
};

/** USDT, "UЅDТ" (Cyrillic), "U$DT", "usdt 🎁" and "U.S.D.T" all become "USDT". */
export function normalizeSymbol(symbol: string): string {
  let out = "";
  for (const ch of symbol.normalize("NFKC")) out += CONFUSABLE[ch] ?? ch;
  return out.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The symbol inside a known contract's name, "Tether USD (USDT)" → "USDT". */
const symbolInName = (name: string) => /\(([^()]+)\)\s*$/.exec(name)?.[1] ?? null;

const registry = new Map<string, { symbols: Map<string, string>; real: Set<string> }>();

/** Per network: protected symbols (normalized → as written) and every real token contract CRYPY knows there. */
function tokensOf(chain: string) {
  let entry = registry.get(chain);
  if (entry) return entry;
  const symbols = new Map<string, string>();
  const real = new Set<string>();
  for (const asset of batchAssets) {
    const deployment = asset.chains[chain];
    if (!deployment) continue;
    symbols.set(normalizeSymbol(asset.symbol), asset.symbol);
    real.add(deployment.address.toLowerCase());
  }
  for (const address of knownContractsFor(chain)) {
    const known = knownContract(chain, address);
    if (!known || (known.kind !== "token" && known.kind !== "wrapped")) continue;
    real.add(address.toLowerCase());
    const symbol = symbolInName(known.name);
    if (symbol && !symbols.has(normalizeSymbol(symbol))) symbols.set(normalizeSymbol(symbol), symbol);
  }
  // The network's own coin as a token ("ETH" on Ethereum) is never real: the coin has no contract.
  const native = getChain(chain)?.nativeSymbol;
  if (native && !symbols.has(normalizeSymbol(native))) symbols.set(normalizeSymbol(native), native);
  entry = { symbols, real };
  registry.set(chain, entry);
  return entry;
}

/**
 * The well-known symbol this token copies, or null. Only symbols whose real contract CRYPY knows on this network are
 * checked (plus the network's own coin), so a token CRYPY has no list for is never called fake.
 */
export function imitatedSymbol(chain: string, address: string | null, symbol: string): string | null {
  if (!address) return null;
  const { symbols, real } = tokensOf(chain);
  if (real.has(address.toLowerCase())) return null;
  return symbols.get(normalizeSymbol(symbol)) ?? null;
}

// ---- Transfers in a wallet's history -------------------------------------------------------------------------------

export interface SuspicionOptions {
  /** The person's other wallets (Portfolio): look-alikes of these count, transfers between them never do. */
  ownWallets?: readonly string[];
  /** Addresses saved in the local address book. */
  book?: readonly string[];
}

/** What the rules need from a transfer, plus whether it was already judged spam. */
type Rated = Transfer & { spam: string | null };

const counterparty = (t: Transfer) => (t.direction === "in" ? t.from : t.to).toLowerCase();
const isZero = (t: Transfer) => t.amount !== null && /^0*$/.test(t.amount);
const isDustValue = (t: Transfer) => t.valueNowUsd !== null && t.valueNowUsd < DUST_USD;

/**
 * One finding (or null) per transfer, in the same order. `list` holds one wallet's transfers (any networks).
 */
export function findSuspicious(
  owner: string,
  list: readonly Rated[],
  options: SuspicionOptions = {},
): (Suspicion | null)[] {
  const me = owner.toLowerCase();
  const own = new Set([me, ...(options.ownWallets ?? []).map((a) => a.toLowerCase())]);
  const book = new Set((options.book ?? []).map((a) => a.toLowerCase()));
  const fake = list.map((t) => (t.kind === "token" ? imitatedSymbol(t.chain, t.asset.address, t.asset.symbol) : null));
  const known = (t: Transfer) => knownContract(t.chain, counterparty(t)) !== null;

  // Real dealings: non-zero, not dust, not spam or fake, and no NFT someone dropped in (NFT spam is common).
  const genuine = list.map(
    (t, i) =>
      t.direction !== "self" &&
      t.amount !== null &&
      !isZero(t) &&
      !isDustValue(t) &&
      !t.spam &&
      !fake[i] &&
      !(t.kind === "nft" && t.direction === "in"),
  );
  // Transactions in which the wallet really moved something: their zero or dust parts belong to a real operation.
  const realTx = new Set(list.filter((_, i) => genuine[i]).map((t) => `${t.chain}:${t.hash.toLowerCase()}`));
  // Who the wallet really dealt with, and the first block each was seen (to tell an older contact from a newer copy).
  const firstSeen = new Map<string, number>();
  list.forEach((t, i) => {
    const other = counterparty(t);
    if (!genuine[i] || own.has(other)) return;
    firstSeen.set(other, Math.min(firstSeen.get(other) ?? Infinity, t.block));
  });

  const imitatedBy = (other: string): { imitates: string; source: ImitatedSource } | null => {
    for (const a of own) if (looksAlike(other, a)) return { imitates: a, source: "own" };
    for (const a of book) if (!book.has(other) && looksAlike(other, a)) return { imitates: a, source: "book" };
    for (const a of firstSeen.keys()) if (looksAlike(other, a)) return { imitates: a, source: "history" };
    return null;
  };

  const out: (Suspicion | null)[] = list.map(() => null);
  const poisoners = new Map<string, { imitates: string; source: ImitatedSource }>();
  list.forEach((t, i) => {
    const other = counterparty(t);
    if (t.direction === "self" || own.has(other)) return;
    const trivial = isZero(t) || isDustValue(t) || fake[i] !== null;
    if (!trivial) return;
    const match = imitatedBy(other);
    if (!match) return;
    poisoners.set(other, match);
    out[i] = { kind: "lookalike", ...match, copies: fake[i], attempt: true };
  });

  list.forEach((t, i) => {
    if (out[i]) return;
    const other = counterparty(t);
    if (t.direction === "self" || own.has(other)) return;
    if (t.direction === "out" && genuine[i]) {
      // A real payment to an address that imitates another one.
      const poisoner = poisoners.get(other);
      let match = poisoner ?? null;
      if (!match && !book.has(other)) {
        const mine = imitatedBy(other);
        // An earlier contact it imitates: only when the earlier one was seen first (the newer address is the copy).
        if (
          mine &&
          (mine.source !== "history" || (firstSeen.get(mine.imitates) ?? Infinity) < (firstSeen.get(other) ?? Infinity))
        )
          match = mine;
      }
      if (match) out[i] = { kind: "sent-to-lookalike", ...match, copies: null, attempt: false };
      return;
    }
    if (t.direction === "in" && fake[i]) {
      out[i] = { kind: "fake-token", imitates: null, source: null, copies: fake[i], attempt: true };
      return;
    }
    const inRealTx = realTx.has(`${t.chain}:${t.hash.toLowerCase()}`);
    if (inRealTx || known(t)) return;
    if (t.kind === "token" && isZero(t)) {
      out[i] = { kind: "zero-value", imitates: null, source: null, copies: null, attempt: true };
      return;
    }
    if (t.direction === "in" && t.kind !== "nft" && !isZero(t) && isDustValue(t) && !firstSeen.has(other))
      out[i] = { kind: "dust", imitates: null, source: null, copies: null, attempt: true };
  });
  return out;
}
