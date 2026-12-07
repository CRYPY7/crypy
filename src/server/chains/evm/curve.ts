import "server-only";
import { type PublicClient, getAddress, parseAbi } from "viem";
import type { ChainConfig, ChainKey } from "@/config/chains";

/**
 * Curve (Phase 3 step 8, the rest of F-105). Curve's pools are many designs (stableswap, cryptoswap, factory pools),
 * so CRYPY doesn't decode them: it asks Curve's own on-chain MetaRegistry which pools hold two coins, and asks each
 * pool what a sale would get (`get_dy`). Nothing is sent: these are read-only calls.
 *
 * Addresses: only the AddressProvider is fixed. It is the same official contract on every network Curve runs on; its
 * entry 7 is that network's MetaRegistry (read once a day, so a new registry is picked up without a code change).
 * tests/unit/curve-live.test.ts checks the registries live.
 */
export const CURVE_ADDRESS_PROVIDER = "0x5ffe7FB82894076ECB99A30D6A32e969e6e35E98";
const METAREGISTRY_ID = 7n;
/** How Curve names the chain's own coin in pools. */
export const CURVE_NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export const addressProviderAbi = parseAbi(["function get_address(uint256 _id) view returns (address)"]);
export const metaRegistryAbi = parseAbi([
  "function find_pools_for_coins(address _from, address _to) view returns (address[])",
  "function get_coin_indices(address _pool, address _from, address _to) view returns (int128, int128, bool)",
  "function get_pool_name(address _pool) view returns (string)",
  "function pool_count() view returns (uint256)",
]);
/** Stableswap pools index coins with int128, cryptoswap pools with uint256: both are tried. */
export const curvePoolAbi = parseAbi([
  "function get_dy(int128 i, int128 j, uint256 dx) view returns (uint256)",
  "function get_dy(uint256 i, uint256 j, uint256 dx) view returns (uint256)",
]);

const DAY_MS = 86_400_000;
const registries = new Map<ChainKey, { at: number; address: string | null }>();

/** The network's Curve MetaRegistry, or null where Curve has none (read from the AddressProvider, cached a day). */
export async function curveMetaRegistry(client: PublicClient, chain: ChainConfig, now = Date.now()) {
  const saved = registries.get(chain.key);
  if (saved && now - saved.at < DAY_MS) return saved.address;
  const address = await client
    .readContract({
      address: CURVE_ADDRESS_PROVIDER,
      abi: addressProviderAbi,
      functionName: "get_address",
      args: [METAREGISTRY_ID],
    })
    .then((a) => (/^0x0{40}$/i.test(a) ? null : getAddress(a)))
    .catch(() => undefined);
  // A failed read isn't remembered (the next call tries again); "no registry" is.
  if (address === undefined) return null;
  registries.set(chain.key, { at: now, address });
  return address;
}

/** For tests. */
export function resetCurveRegistries() {
  registries.clear();
}
