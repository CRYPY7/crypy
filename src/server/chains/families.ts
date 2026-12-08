import "server-only";
import type { Network } from "@/config/networks";
import { liveNetworks } from "@/config/networks";
import type { BaseFamilyAdapter } from "@/lib/chains/types";
import { evmAdapter } from "./evm/adapter";
import { tronAdapter } from "./tron/adapter";

/**
 * In search, Tron is asked about a transaction only in its own form (64 hex characters without 0x): a 0x hash is an
 * EVM hash, and asking Tron too would cost two reads and could slow every EVM search. The transaction page itself
 * (?chain=tron) accepts both forms.
 */
const tronSearchAdapter: BaseFamilyAdapter<Network> = {
  ...(tronAdapter as BaseFamilyAdapter<Network>),
  parseTxId: (input) => (/^[0-9a-fA-F]{64}$/.test(input.trim()) ? tronAdapter.parseTxId(input) : null),
};

/**
 * Every chain family's adapter, for family-agnostic work (the search resolver, Tron step 1). EVM tools keep using
 * `registry` in ./registry.ts, which holds EVM chains only. A family's chains are offered only while they are live.
 */
export const familyAdapters: BaseFamilyAdapter<Network>[] = [
  evmAdapter as BaseFamilyAdapter<Network>,
  tronSearchAdapter,
];

export function familyChains(adapter: BaseFamilyAdapter<Network>): Network[] {
  return liveNetworks.filter((network) => network.family === adapter.family);
}
