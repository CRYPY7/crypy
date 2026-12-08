import type { Network, NetworkKey } from "@/config/networks";
import {
  type AddressKind,
  type AddressLookup,
  type ParsedAddress,
  type TxLookup,
  isActiveLookup,
} from "@/lib/chains/types";

/** What search needs from a chain family's adapter. */
export interface SearchAdapter<K extends string, C> {
  family: string;
  parseAddress(input: string): ParsedAddress | null;
  parseTxId(input: string): string | null;
  lookupAddress(chain: C, address: string): Promise<AddressLookup<K>>;
  lookupTransaction(chain: C, hash: string): Promise<TxLookup<K> | null>;
}

/**
 * The families search asks. Every family (Tron step 1) for the search box; EVM only for the EVM address pages, whose
 * results then carry EVM chain keys.
 */
export interface ResolverRegistry<K extends string = NetworkKey, C extends { key: string } = Network> {
  adapters: SearchAdapter<K, C>[];
  chainsFor(adapter: SearchAdapter<K, C>): C[];
}

export interface Choice<K extends string = NetworkKey> {
  chain: K;
  kind: AddressKind | "tx";
  /** Locale-free path, e.g. "/token/bsc/0x…". */
  path: string;
  /** For addresses: what was found on this chain (identity, token, native balance). */
  lookup?: AddressLookup<K>;
}

export type ResolveResult<K extends string = NetworkKey> =
  | { status: "invalid" }
  /** Mixed-case address whose EIP-55 checksum doesn't match: almost always a typo. */
  | { status: "bad-checksum"; address: string }
  | {
      status: "address";
      address: string;
      checksumValid: boolean | null;
      lookups: AddressLookup<K>[];
      unavailable: K[];
      /** Where to go; null when the user must choose. */
      target: string | null;
      /** One entry per chain where the address is in use. */
      choices: Choice<K>[];
      /** Locale-free path of the all-chains address page. */
      overview: string;
      /** Chains that answered but where the address shows no activity. */
      inactive: K[];
      /** The ENS name that was searched, when the address came from one (F-247). */
      ens?: string;
    }
  /** A well-formed `.eth` name that points to no Ethereum address. */
  | { status: "ens-not-found"; name: string }
  | { status: "tx"; hash: string; found: TxLookup<K>[]; unavailable: K[]; target: string | null; choices: Choice<K>[] }
  | { status: "not-found"; kind: "tx"; unavailable: K[] }
  | { status: "unavailable"; unavailable: K[] };

const LOOKUP_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms = LOOKUP_TIMEOUT_MS): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

type Settled<K, T> = { chain: K; ok: true; value: T } | { chain: K; ok: false };

async function settleAcross<K extends string, C extends { key: string }, T>(
  pairs: { adapter: SearchAdapter<K, C>; chain: C }[],
  run: (adapter: SearchAdapter<K, C>, chain: C) => Promise<T>,
): Promise<Settled<K, T>[]> {
  return Promise.all(
    pairs.map(async ({ adapter, chain }) => {
      try {
        return { chain: chain.key as K, ok: true as const, value: await withTimeout(run(adapter, chain)) };
      } catch {
        return { chain: chain.key as K, ok: false as const };
      }
    }),
  );
}

/**
 * Works out what a pasted value is and where it lives.
 * 1. Every registered family checks the format (so new families plug in with no change here).
 * 2. Live lookups run on all matching chains in parallel; a failing chain is reported, never hidden.
 */
export async function resolveSearch<K extends string, C extends { key: string }>(
  input: string,
  registry: ResolverRegistry<K, C>,
): Promise<ResolveResult<K>> {
  const value = input.trim().slice(0, 200);

  // Transaction hashes
  const txCandidates = registry.adapters.flatMap((adapter) => {
    const hash = adapter.parseTxId(value);
    return hash ? registry.chainsFor(adapter).map((chain) => ({ adapter, chain, hash })) : [];
  });
  if (txCandidates.length > 0) {
    // Each family writes the id its own way (EVM: 0x…; Tron: bare hex), so each chain is asked with its own form.
    const hash = txCandidates[0]!.hash;
    const formOf = new Map(txCandidates.map((c) => [c.chain.key, c.hash]));
    const settled = await settleAcross(txCandidates, (adapter, chain) =>
      adapter.lookupTransaction(chain, formOf.get(chain.key)!),
    );
    const found = settled.flatMap((s) => (s.ok && s.value ? [s.value] : []));
    const unavailable = settled.filter((s) => !s.ok).map((s) => s.chain);
    if (found.length === 0) {
      return unavailable.length === txCandidates.length
        ? { status: "unavailable", unavailable }
        : { status: "not-found", kind: "tx", unavailable };
    }
    const choices = found.map((tx) => ({
      chain: tx.chain,
      kind: "tx" as const,
      path: `/tx/${tx.hash}?chain=${tx.chain}`,
    }));
    return { status: "tx", hash, found, unavailable, target: choices.length === 1 ? choices[0]!.path : null, choices };
  }

  // Addresses
  const addressCandidates = registry.adapters.flatMap((adapter) => {
    const parsed = adapter.parseAddress(value);
    return parsed ? registry.chainsFor(adapter).map((chain) => ({ adapter, chain, parsed })) : [];
  });
  if (addressCandidates.length > 0) {
    const { normalized: address, checksumValid } = addressCandidates[0]!.parsed;
    if (checksumValid === false) return { status: "bad-checksum", address: value };
    const settled = await settleAcross(addressCandidates, (adapter, chain) => adapter.lookupAddress(chain, address));
    const lookups = settled.flatMap((s) => (s.ok ? [s.value] : []));
    const unavailable = settled.filter((s) => !s.ok).map((s) => s.chain);
    if (lookups.length === 0) return { status: "unavailable", unavailable };

    // One address can be a different thing on every chain. Only chains where it is in use count.
    const overview = `/address/${address}`;
    const active = lookups.filter(isActiveLookup);
    const inactive = lookups.filter((lookup) => !isActiveLookup(lookup)).map((lookup) => lookup.chain);
    const choices: Choice<K>[] = active.map((lookup) => ({
      chain: lookup.chain,
      kind: lookup.kind,
      path: lookup.kind === "token" ? `/token/${lookup.chain}/${address}` : `${overview}?chain=${lookup.chain}`,
      lookup,
    }));
    // Used on one chain: open it. On several: the user chooses (or opens the overview). On none: the overview.
    const only = choices.length === 1 ? choices[0]! : null;
    const target = only ? (only.kind === "token" ? only.path : overview) : choices.length === 0 ? overview : null;
    return { status: "address", address, checksumValid, lookups, unavailable, target, choices, overview, inactive };
  }

  return { status: "invalid" };
}
