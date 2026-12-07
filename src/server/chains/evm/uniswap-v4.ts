import "server-only";
import { type Hex, encodeAbiParameters, getAddress, keccak256, parseAbi, zeroAddress } from "viem";
import type { ChainKey } from "@/config/chains";

/**
 * Uniswap v4 (Phase 3 step 7, F-105). Unlike v2 and v3 there is no pool contract per pair: every pool lives inside one
 * PoolManager and is named by the hash of its key (two currencies, fee, tick spacing and a "hooks" contract). Pools
 * are read through the StateView lens; the V4Quoter simulates a trade without sending anything.
 *
 * Hooks are custom code that runs on every trade or liquidity change (fees, limits, anything). A pool with hooks is
 * listed and labelled but never used for a price: its quoted price may not be what a trade gets.
 *
 * Addresses are Uniswap's official deployments; each chain's StateView, PositionManager and V4Quoter must report the
 * same PoolManager (tests/unit/uniswap-v4-live.test.ts checks this on-chain).
 */
export interface V4Deployment {
  poolManager: string;
  stateView: string;
  positionManager: string;
  quoter: string;
}

export const v4Deployments: Partial<Record<ChainKey, V4Deployment>> = {
  ethereum: {
    poolManager: "0x000000000004444c5dc75cb358380d2e3de08a90",
    stateView: "0x7ffe42c4a5deea5b0fec41c94c136cf115597227",
    positionManager: "0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e",
    quoter: "0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203",
  },
  bsc: {
    poolManager: "0x28e2ea090877bf75740558f6bfb36a5ffee9e9df",
    stateView: "0xd13dd3d6e93f276fafc9db9e6bb47c1180aee0c4",
    positionManager: "0x7a4a5c919ae2541aed11041a1aeee68f1287f95b",
    quoter: "0x9f75dd27d6664c475b90e105573e550ff69437b0",
  },
  base: {
    poolManager: "0x498581ff718922c3f8e6a244956af099b2652b2b",
    stateView: "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71",
    positionManager: "0x7c5f5a4bbd8fd63184577525326123b519429bdc",
    quoter: "0x0d5e0f971ed27fbff6c2837bf31316121532048d",
  },
  arbitrum: {
    poolManager: "0x360e68faccca8ca495c1b759fd9eee466db9fb32",
    stateView: "0x76fd297e2d437cd7f76d50f01afe6160f86e9990",
    positionManager: "0xd88f38f930b7952f2db2432cb002e7abbf3dd869",
    quoter: "0x3972c00f7ed4885e145823eb7c655375d275a1c5",
  },
  polygon: {
    poolManager: "0x67366782805870060151383f4bbff9dab53e5cd6",
    stateView: "0x5ea1bd7974c8a611cbab0bdcafcb1d9cc9b3ba5a",
    positionManager: "0x1ec2ebf4f37e7363fdfe3551602425af0b3ceef9",
    quoter: "0xb3d5c3dfc3a7aebff71895a7191796bffc2c81b9",
  },
  optimism: {
    poolManager: "0x9a13f98cb987694c9f086b1f5eb990eea8264ec3",
    stateView: "0xc18a3169788f4f75a170290584eca6395c75ecdb",
    positionManager: "0x3c3ea4b57a46241e54610e5f022e5c45859a1017",
    quoter: "0x1f3131a13296fb91c90870043742c3cdbff1a8d7",
  },
  avalanche: {
    poolManager: "0x06380c0e0912312b5150364b9dc4542ba0dbbc85",
    stateView: "0xc3c9e198c735a4b97e3e683f391ccbdd60b69286",
    positionManager: "0xb74b1f14d2754acfcbbe1a221023a5cf50ab8acd",
    quoter: "0xbe40675bb704506a3c2ccfb762dcfd1e979845c2",
  },
};

/** The fee / tick-spacing pairs Uniswap's interface offers for new pools (hook-free pools are searched with these). */
export const STANDARD_KEYS: readonly { fee: number; tickSpacing: number }[] = [
  { fee: 100, tickSpacing: 1 },
  { fee: 500, tickSpacing: 10 },
  { fee: 3000, tickSpacing: 60 },
  { fee: 10000, tickSpacing: 200 },
];

export interface PoolKey {
  currency0: string;
  currency1: string;
  fee: number;
  tickSpacing: number;
  hooks: string;
}

/** A key's two currencies in the PoolManager's order (lower address first; the chain's own coin is address 0). */
export function sortedKey(
  a: string,
  b: string,
  fee: number,
  tickSpacing: number,
  hooks: string = zeroAddress,
): PoolKey {
  const [x, y] = [getAddress(a), getAddress(b)];
  const [currency0, currency1] = x.toLowerCase() < y.toLowerCase() ? [x, y] : [y, x];
  return { currency0, currency1, fee, tickSpacing, hooks: getAddress(hooks) };
}

/** The pool's id: keccak256 of its ABI-encoded key. */
export function poolId(key: PoolKey): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
      [getAddress(key.currency0), getAddress(key.currency1), key.fee, key.tickSpacing, getAddress(key.hooks)],
    ),
  );
}

export const hasHooks = (key: PoolKey) => key.hooks.toLowerCase() !== zeroAddress;

export const stateViewAbi = parseAbi([
  "function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)",
  "function poolManager() view returns (address)",
]);
export const positionManagerAbi = parseAbi([
  "function poolKeys(bytes25 poolId) view returns (address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)",
  "function poolManager() view returns (address)",
]);
export const quoterAbi = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct QuoteExactSingleParams { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }",
  "function quoteExactInputSingle(QuoteExactSingleParams params) returns (uint256 amountOut, uint256 gasEstimate)",
  "function poolManager() view returns (address)",
]);

/** PoolManager events (topic 0) that name a pool in topic 1. */
export const V4_EVENTS = {
  initialize: keccak256(
    new TextEncoder().encode("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)"),
  ),
  swap: keccak256(new TextEncoder().encode("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)")),
  modifyLiquidity: keccak256(new TextEncoder().encode("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")),
} as const;

/** The quoter call that sells `amount` of `sell` into a pool. */
export function quoteCall(deployment: V4Deployment, key: PoolKey, sell: string, amount: bigint) {
  return {
    address: getAddress(deployment.quoter),
    abi: quoterAbi,
    functionName: "quoteExactInputSingle" as const,
    args: [
      {
        poolKey: {
          currency0: getAddress(key.currency0),
          currency1: getAddress(key.currency1),
          fee: key.fee,
          tickSpacing: key.tickSpacing,
          hooks: getAddress(key.hooks),
        },
        zeroForOne: getAddress(sell).toLowerCase() === key.currency0.toLowerCase(),
        exactAmount: amount,
        hookData: "0x",
      },
    ] as const,
  };
}
