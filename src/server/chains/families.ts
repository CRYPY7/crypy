import "server-only";
import type { Network } from "@/config/networks";
import { liveNetworks } from "@/config/networks";
import type { BaseFamilyAdapter } from "@/lib/chains/types";
import { evmAdapter } from "./evm/adapter";
import { tronAdapter } from "./tron/adapter";

/**
 * Every chain family's adapter, for family-agnostic work (the search resolver, Tron step 1). EVM tools keep using
 * `registry` in ./registry.ts, which holds EVM chains only. A family's chains are offered only while they are live.
 */
export const familyAdapters: BaseFamilyAdapter<Network>[] = [
  evmAdapter as BaseFamilyAdapter<Network>,
  tronAdapter as BaseFamilyAdapter<Network>,
];

export function familyChains(adapter: BaseFamilyAdapter<Network>): Network[] {
  return liveNetworks.filter((network) => network.family === adapter.family);
}
