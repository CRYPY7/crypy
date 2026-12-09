import "server-only";
import { type Hex, decodeFunctionResult, getAddress, zeroAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { getEvmClient } from "@/server/chains/evm/providers";

/**
 * Which kind of proxy a contract is, read on-chain (Contract Reader). Checked in this order:
 *   - EIP-1167 minimal clone: the code itself names the implementation;
 *   - EIP-1967: the implementation slot, or the beacon slot (the beacon's `implementation()`);
 *   - EIP-1822 (UUPS, older) and the old OpenZeppelin/ZeppelinOS slot;
 *   - EIP-2535 diamond: `facets()` through the loupe (one implementation per facet).
 * API-cost: one getCode, four storage reads and at most two calls, on the free node rotation.
 */
export type ProxyKind = "eip1167" | "eip1967" | "beacon" | "eip1822" | "zeppelinos" | "diamond";

export interface ProxyInfo {
  kind: ProxyKind;
  /** Where the code runs now. A diamond lists one address per facet (its first ones, at most MAX_FACETS). */
  implementations: string[];
  /** Beacon proxies: the beacon contract. */
  beacon?: string;
}

export const SLOTS = {
  eip1967: "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
  beacon: "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
  eip1822: "0xc5f16f0fcc639fa48a6947836d9850f504798523bf8c9a3a87d5876cf622bcf7",
  zeppelinos: "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3",
} as const;

export const MAX_FACETS = 30;
const CLONE = /^0x363d3d373d3d3d363d73([0-9a-fA-F]{40})5af43d82803e903d91602b57fd5bf3$/;

const implementationAbi = [
  {
    type: "function",
    name: "implementation",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

const facetsAbi = [
  {
    type: "function",
    name: "facets",
    stateMutability: "view",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "tuple[]",
        components: [
          { name: "facetAddress", type: "address" },
          { name: "functionSelectors", type: "bytes4[]" },
        ],
      },
    ],
  },
] as const;

/** The implementation named by an EIP-1167 clone's code, or null. Exported for tests. */
export function cloneTarget(code: string | undefined): string | null {
  const match = code ? CLONE.exec(code) : null;
  return match ? getAddress(`0x${match[1]}`) : null;
}

/** An address held in a storage word, or null for an empty word. Exported for tests. */
export function slotAddress(word: string | undefined | null): string | null {
  if (!word || !/^0x[0-9a-fA-F]{1,64}$/.test(word) || /^0x0*$/.test(word)) return null;
  const address = getAddress(`0x${word.slice(2).padStart(64, "0").slice(-40)}`);
  return address === zeroAddress ? null : address;
}

/** Facet addresses from a `facets()` answer (unique, non-zero, with at least one selector). Exported for tests. */
export function facetAddresses(data: Hex): string[] {
  try {
    const facets = decodeFunctionResult({ abi: facetsAbi, functionName: "facets", data });
    const out: string[] = [];
    for (const facet of facets) {
      if (facet.facetAddress === zeroAddress || facet.functionSelectors.length === 0) continue;
      const address = getAddress(facet.facetAddress);
      if (!out.includes(address)) out.push(address);
      if (out.length >= MAX_FACETS) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Never throws: a read that fails counts as "not that kind of proxy". */
export async function detectProxy(chain: ChainConfig, address: string, knownCode?: string): Promise<ProxyInfo | null> {
  const client = getEvmClient(chain);
  const target = getAddress(address);
  const read = (slot: string) => client.getStorageAt({ address: target, slot: slot as Hex }).catch(() => null);
  const [code, impl, beacon, uups, zos] = await Promise.all([
    knownCode !== undefined ? Promise.resolve(knownCode) : client.getCode({ address: target }).catch(() => undefined),
    read(SLOTS.eip1967),
    read(SLOTS.beacon),
    read(SLOTS.eip1822),
    read(SLOTS.zeppelinos),
  ]);
  if (!code || code === "0x") return null;
  const clone = cloneTarget(code);
  if (clone) return { kind: "eip1167", implementations: [clone] };
  const direct = slotAddress(impl);
  if (direct) return { kind: "eip1967", implementations: [direct] };
  const beaconAddress = slotAddress(beacon);
  if (beaconAddress) {
    const implementation = await client
      .readContract({ address: beaconAddress as Hex, abi: implementationAbi, functionName: "implementation" })
      .catch(() => null);
    if (implementation && implementation !== zeroAddress)
      return { kind: "beacon", implementations: [getAddress(implementation)], beacon: beaconAddress };
  }
  const older = slotAddress(uups);
  if (older) return { kind: "eip1822", implementations: [older] };
  const zeppelin = slotAddress(zos);
  if (zeppelin) return { kind: "zeppelinos", implementations: [zeppelin] };
  const answer = await client.call({ to: target, data: "0x7a0ed627" }).catch(() => null);
  const facets = answer?.data ? facetAddresses(answer.data) : [];
  if (facets.length > 0) return { kind: "diamond", implementations: facets };
  return null;
}
