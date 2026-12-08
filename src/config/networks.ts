import { chains, liveChains } from "./chains";
import { type Network, type NetworkKey, tron } from "./tron";

export type { Network, NetworkKey } from "./tron";

/**
 * Networks of every family (Tron step 1). Family-agnostic code (the search resolver, entity pages) uses these; EVM
 * tools keep `chains` / `liveChains`, which hold EVM networks only.
 */
export const networks: readonly Network[] = [...chains, tron];

export function getNetwork(key: string): Network | undefined {
  return networks.find((network) => network.key === key);
}

/** Live networks of every family. Tron joins once its step 1 pages are built and checked. */
export const liveNetworks: readonly Network[] = [...liveChains, ...(tron.status === "live" ? [tron] : [])];

export function isNetworkKey(key: string): key is NetworkKey {
  return networks.some((network) => network.key === key);
}
