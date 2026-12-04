import "server-only";
import type { ChainKey } from "@/config/chains";
import type { PoolSource } from "./pool-lookup";

/**
 * DEX settings used by the on-chain price engine (and later by the Market tab, M5.5).
 * Factory addresses are the official deployments; checksums are verified by a unit test.
 */
export interface QuoteToken {
  address: string;
  decimals: number;
  /** Stablecoins are the USD anchor ($1). The wrapped native coin is priced against them first. */
  role: "stable" | "wrapped-native";
}

/** One exchange the price engine reads: its design and factory (see pool-lookup.ts). */
export interface DexConfig extends PoolSource {
  name: string;
}

export interface ChainDex {
  quotes: QuoteToken[];
  dexes: DexConfig[];
}

export const chainDex: Record<ChainKey, ChainDex> = {
  ethereum: {
    quotes: [
      { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6, role: "stable" }, // USDC
      { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6, role: "stable" }, // USDT
      { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18, role: "wrapped-native" }, // WETH
    ],
    dexes: [
      { name: "Uniswap v2", design: "v2", factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f" },
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
        fees: [500, 3000, 10000],
      },
    ],
  },
  bsc: {
    quotes: [
      { address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18, role: "stable" }, // USDT
      { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18, role: "stable" }, // USDC
      { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", decimals: 18, role: "wrapped-native" }, // WBNB
    ],
    dexes: [
      { name: "PancakeSwap v2", design: "v2", factory: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73" },
      {
        name: "PancakeSwap v3",
        design: "v3",
        factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
        fees: [100, 500, 2500, 10000],
      },
    ],
  },
  // Base, Arbitrum, Polygon: factories checked on-chain 2026-11-21 (each lists a WETH/WPOL–USDC pool).
  base: {
    quotes: [
      { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6, role: "stable" }, // USDC
      { address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", decimals: 6, role: "stable" }, // USDT
      { address: "0x4200000000000000000000000000000000000006", decimals: 18, role: "wrapped-native" }, // WETH
    ],
    dexes: [
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD",
        fees: [100, 500, 3000, 10000],
      },
      { name: "Uniswap v2", design: "v2", factory: "0x8909Dc15e40173Ff4699343b6eB8132c65e18eC6" },
      {
        name: "PancakeSwap v3",
        design: "v3",
        factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
        fees: [100, 500, 2500, 10000],
      },
      // Aerodrome (2026-12-04): its v2 factory lists a WETH–USDC pool with $310k of USDC, its Slipstream factory one
      // with $165k (tick spacing 100).
      { name: "Aerodrome", design: "solidly", factory: "0x420DD381b31aEf6683db6B902084cB0FFECe40Da" },
      {
        name: "Aerodrome Slipstream",
        design: "cl",
        factory: "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A",
        tickSpacings: [1, 10, 50, 100, 200, 2000],
      },
    ],
  },
  arbitrum: {
    quotes: [
      { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6, role: "stable" }, // USDC
      { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6, role: "stable" }, // USDT
      { address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", decimals: 18, role: "wrapped-native" }, // WETH
    ],
    dexes: [
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
        fees: [100, 500, 3000, 10000],
      },
      { name: "SushiSwap", design: "v2", factory: "0xc35DADB65012eC5796536bD9864eD8773aBc74C4" },
    ],
  },
  polygon: {
    quotes: [
      { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6, role: "stable" }, // USDC
      { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6, role: "stable" }, // USDT
      { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", decimals: 18, role: "wrapped-native" }, // WPOL
    ],
    dexes: [
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
        fees: [100, 500, 3000, 10000],
      },
      { name: "QuickSwap", design: "v2", factory: "0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32" },
    ],
  },
  // Optimism, Avalanche, Linea: factories checked on-chain 2026-12-04 (each lists a wrapped-native–USDC pool).
  optimism: {
    quotes: [
      { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6, role: "stable" }, // USDC
      { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", decimals: 6, role: "stable" }, // USDT
      { address: "0x4200000000000000000000000000000000000006", decimals: 18, role: "wrapped-native" }, // WETH
    ],
    dexes: [
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
        fees: [100, 500, 3000, 10000],
      },
      { name: "Uniswap v2", design: "v2", factory: "0x0c3c1c532F1e39EdF36BE9Fe0bE1410313E074Bf" },
      // Velodrome v2 and Slipstream (checked 2026-12-04: both list WETH–USDC pools; VELO trades only there).
      { name: "Velodrome", design: "solidly", factory: "0xF1046053aa5682b4F9a81b5481394DA16BE5FF5a" },
      {
        name: "Velodrome Slipstream",
        design: "cl",
        factory: "0xCc0bDDB707055e04e497aB22a59c2aF4391cd12F",
        tickSpacings: [1, 10, 50, 100, 200, 2000],
      },
    ],
  },
  avalanche: {
    quotes: [
      { address: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", decimals: 6, role: "stable" }, // USDC
      { address: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7", decimals: 6, role: "stable" }, // USDt
      { address: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", decimals: 18, role: "wrapped-native" }, // WAVAX
    ],
    dexes: [
      { name: "Trader Joe", design: "v2", factory: "0x9Ad6C38BE94206cA50bb0d90783181662f0Cfa10" },
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x740b1c1de25031C31FF4fC9A62f554A55cdC1baD",
        fees: [100, 500, 3000, 10000],
      },
      { name: "Pangolin", design: "v2", factory: "0xefa94DE7a4656D787667C749f7E1223D71E9FD88" },
    ],
  },
  linea: {
    quotes: [
      { address: "0x176211869cA2b568f2A7D4EE941E073a821EE1ff", decimals: 6, role: "stable" }, // USDC
      { address: "0xA219439258ca9da29E9Cc4cE5596924745e12B93", decimals: 6, role: "stable" }, // USDT
      { address: "0xe5D7C2a44FfDDf6b295A15c148167daaAf5Cf34f", decimals: 18, role: "wrapped-native" }, // WETH
    ],
    dexes: [
      {
        name: "PancakeSwap v3",
        design: "v3",
        factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
        fees: [100, 500, 2500, 10000],
      },
      {
        name: "Uniswap v3",
        design: "v3",
        factory: "0x31FAfd4889FA1269F7a13A66eE0fB458f27D72A9",
        fees: [100, 500, 3000, 10000],
      },
      { name: "PancakeSwap v2", design: "v2", factory: "0x02a84c1b3BBD7401a5f7fa98a384EBC70bB5749E" },
      // Linea's own exchanges hold most of its liquidity (checked 2026-12-04 on each pool's factory()): Etherex CL,
      // Nile CL (fee tiers), Lynex (Algebra) and the Etherex and Lynex legacy (Solidly) pairs.
      {
        name: "Etherex",
        design: "cl",
        factory: "0xAe334f70A7FC44FCC2df9e6A37BC032497Cf80f1",
        tickSpacings: [1, 5, 10, 50, 100, 200],
      },
      {
        name: "Nile",
        design: "v3",
        factory: "0xAAA32926fcE6bE95ea2c51cB4Fcb60836D320C42",
        fees: [100, 250, 500, 3000, 10000],
      },
      { name: "Lynex", design: "algebra", factory: "0x622b2c98123D303ae067DB4925CD6282B3A08D0F" },
      {
        name: "Etherex legacy",
        design: "solidly",
        factory: "0xC0b920f6f1d6122B8187c031554dc8194F644592",
        solidlyLookup: "getPair",
      },
      {
        name: "Lynex legacy",
        design: "solidly",
        factory: "0xBc7695Fd00E3b32D08124b7a4287493aEE99f9ee",
        solidlyLookup: "getPair",
      },
    ],
  },
};

/**
 * Factories used to recognise liquidity pools in transactions (not for pricing, which stays on `dexes` to stay fast).
 * A pool counts as verified only when one of these factories lists it (getPair / getPool), because any contract can
 * claim a factory. All addresses were checked on-chain on 2026-11-20 (allPairsLength / owner answered).
 */
/** v2 and v3 factories of the price engine's exchanges (other designs aren't verified in transactions yet). */
function txFactories(chain: ChainKey): { name: string; protocol: "v2" | "v3"; factory: string }[] {
  return chainDex[chain].dexes.flatMap((d) =>
    d.design === "v2" || d.design === "v3" ? [{ name: d.name, protocol: d.design, factory: d.factory }] : [],
  );
}

export const poolFactories: Record<ChainKey, { name: string; protocol: "v2" | "v3"; factory: string }[]> = {
  ethereum: [
    ...txFactories("ethereum"),
    { name: "SushiSwap", protocol: "v2", factory: "0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac" },
    { name: "PancakeSwap v2", protocol: "v2", factory: "0x1097053Fd2ea711dad45caCcc45EfF7548fCB362" },
    { name: "PancakeSwap v3", protocol: "v3", factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865" },
  ],
  bsc: [
    ...txFactories("bsc"),
    { name: "Uniswap v2", protocol: "v2", factory: "0x8909Dc15e40173Ff4699343b6eB8132c65e18eC6" },
    { name: "Uniswap v3", protocol: "v3", factory: "0xdB1d10011AD0Ff90774D0C6Bb92e5C5c8b4461F7" },
    { name: "Biswap", protocol: "v2", factory: "0x858E3312ed3A876947EA49d572A7C42DE08af7EE" },
  ],
  base: [...txFactories("base")],
  arbitrum: [
    ...txFactories("arbitrum"),
    { name: "Uniswap v2", protocol: "v2", factory: "0xf1D7CC64Fb4452F05c498126312eBE29f30Fbcf9" },
    { name: "PancakeSwap v3", protocol: "v3", factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865" },
  ],
  polygon: [
    ...txFactories("polygon"),
    { name: "SushiSwap", protocol: "v2", factory: "0xc35DADB65012eC5796536bD9864eD8773aBc74C4" },
    { name: "Uniswap v2", protocol: "v2", factory: "0x9e5A52f57b3038F1B8EeE45F28b3C1967e22799C" },
  ],
  optimism: [...txFactories("optimism")],
  avalanche: [
    ...txFactories("avalanche"),
    { name: "Uniswap v2", protocol: "v2", factory: "0x9e5A52f57b3038F1B8EeE45F28b3C1967e22799C" },
  ],
  linea: [
    ...txFactories("linea"),
    { name: "SushiSwap", protocol: "v2", factory: "0xFbc12984689e5f15626Bad03Ad60160Fe98B303C" },
  ],
};
