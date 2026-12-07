import "server-only";
import { type PublicClient, getAddress, keccak256, parseAbi, zeroAddress } from "viem";
import type { ChainConfig, ChainKey } from "@/config/chains";
import { chainDex } from "./dex";

/**
 * Balancer v2 (Phase 3 step 8b, the rest of F-105). Like Uniswap v4, every Balancer v2 pool keeps its coins in one
 * Vault, named by a pool id. The Vault is Balancer's official contract at the same address on every network it runs
 * on; CRYPY uses it on a network only when the Vault there reports that network's wrapped coin (`WETH()`), checked
 * once a day. Balancer v3 (a newer, separate Vault) is not read yet.
 *
 * Prices come from the Vault's own `queryBatchSwap`, which works out a swap without making it (an `eth_call`; nothing
 * is sent).
 */
export const BALANCER_V2_VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8";

export const balancerVaultAbi = parseAbi([
  "function WETH() view returns (address)",
  "function getPool(bytes32 poolId) view returns (address, uint8)",
  "function getPoolTokens(bytes32 poolId) view returns (address[] tokens, uint256[] balances, uint256 lastChangeBlock)",
  "struct BatchSwapStep { bytes32 poolId; uint256 assetInIndex; uint256 assetOutIndex; uint256 amount; bytes userData; }",
  "struct FundManagement { address sender; bool fromInternalBalance; address recipient; bool toInternalBalance; }",
  "function queryBatchSwap(uint8 kind, BatchSwapStep[] swaps, address[] assets, FundManagement funds) returns (int256[] assetDeltas)",
]);

/** Vault events (topic 0) that name a pool id in topic 1. */
export const BALANCER_EVENTS = {
  swap: keccak256(new TextEncoder().encode("Swap(bytes32,address,address,uint256,uint256)")),
  poolBalanceChanged: keccak256(
    new TextEncoder().encode("PoolBalanceChanged(bytes32,address,address[],int256[],uint256[])"),
  ),
} as const;

const DAY_MS = 86_400_000;
const vaults = new Map<ChainKey, { at: number; ok: boolean }>();

/** Whether Balancer's v2 Vault runs on this network (its WETH() is the network's wrapped coin), cached a day. */
export async function balancerVaultOn(client: PublicClient, chain: ChainConfig, now = Date.now()): Promise<boolean> {
  const saved = vaults.get(chain.key);
  if (saved && now - saved.at < DAY_MS) return saved.ok;
  const wrapped = chainDex[chain.key].quotes.find((q) => q.role === "wrapped-native")!;
  const weth = await client
    .readContract({ address: BALANCER_V2_VAULT, abi: balancerVaultAbi, functionName: "WETH" })
    .catch((error: unknown) =>
      // No contract there (or not a Vault): a definite "no". A network error: not remembered.
      error instanceof Error && /returned no data|reverted/i.test(error.message) ? zeroAddress : null,
    );
  if (weth === null) return false;
  const ok = weth.toLowerCase() === wrapped.address.toLowerCase();
  vaults.set(chain.key, { at: now, ok });
  return ok;
}

/** The query that sells `amount` of `sell` for `buy` in one pool (GIVEN_IN). */
export function querySaleCall(poolId: string, sell: string, buy: string, amount: bigint) {
  return {
    address: BALANCER_V2_VAULT as `0x${string}`,
    abi: balancerVaultAbi,
    functionName: "queryBatchSwap" as const,
    args: [
      0,
      [{ poolId: poolId as `0x${string}`, assetInIndex: 0n, assetOutIndex: 1n, amount, userData: "0x" as const }],
      [getAddress(sell), getAddress(buy)],
      { sender: zeroAddress, fromInternalBalance: false, recipient: zeroAddress, toInternalBalance: false },
    ] as const,
  };
}

/** Tokens received in a query's answer (the bought asset's delta is negative). */
export function boughtAmount(deltas: readonly bigint[]): bigint | null {
  const out = deltas[1];
  return out !== undefined && out < 0n ? -out : null;
}

/** For tests. */
export function resetBalancerVaults() {
  vaults.clear();
}
