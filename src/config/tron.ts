import type { ChainId } from "@/lib/chains/caip";
import type { ChainCapabilities, ChainConfig, ChainKey } from "./chains";

/**
 * Tron (step 1, X-22): browser-safe network data. Tron is its own chain family: its addresses are base58check
 * (T…), its coin is TRX (6 decimals), and its fees are paid with energy and bandwidth. EVM-only code keeps using
 * `ChainConfig` and `liveChains` (which never contain Tron); family-agnostic code (search, entity pages) uses
 * `Network` and `getNetwork`.
 */
export interface TronCapabilities extends ChainCapabilities {
  /** CRYPY can build the revoke transaction itself (EVM: yes; Tron: not yet, step 2). */
  revoke: boolean;
}

export interface TronChainConfig {
  key: "tron";
  /** CAIP-2 per the ChainAgnostic Tron namespace (decimal of eth_chainId 0x2b6653dc), as Alchemy reports it. */
  caip2: ChainId;
  family: "tron";
  name: string;
  nativeSymbol: "TRX";
  nativeDecimals: 6;
  explorer: { name: string; url: string };
  /** Free Tron JSON-RPC endpoints (eth_call, eth_getBalance), tried after Alchemy and any configured extras. */
  publicJsonRpcUrls: string[];
  /** Free endpoints of Tron's own HTTP API (/wallet/…), in order. */
  publicHttpUrls: string[];
  /** TronGrid: the HTTP API plus its free account index (/v1/accounts/…). */
  tronGridUrl: string;
  alchemyNetwork: string;
  /**
   * SunSwap v2 (a Uniswap v2 design), for prices. Addresses from SUN.io's docs (docs.sun.io, SunSwap V2 → Contract
   * Addresses, checked 2026-12-08); the router's WETH() is checked to be WTRX by the live tests.
   */
  sunswapV2: { factory: string; router: string };
  /** Coins prices are read against: stablecoins ($1) and the wrapped coin (priced from its stablecoin pool). */
  quotes: readonly { address: string; decimals: number; role: "stable" | "wrapped-native" }[];
  /** Well-known TRC-20 tokens (base58), read one by one when TronGrid's index isn't available. */
  commonTokens: readonly string[];
  capabilities: TronCapabilities;
  status: "live" | "beta" | "planned";
}

export const TRON_CAIP2: ChainId = "tron:728126428";

export const tron: TronChainConfig = {
  key: "tron",
  caip2: TRON_CAIP2,
  family: "tron",
  name: "Tron",
  nativeSymbol: "TRX",
  nativeDecimals: 6,
  explorer: { name: "Tronscan", url: "https://tronscan.org" },
  publicJsonRpcUrls: ["https://tron-rpc.publicnode.com/jsonrpc"],
  publicHttpUrls: ["https://tron-rpc.publicnode.com"],
  tronGridUrl: "https://api.trongrid.io",
  alchemyNetwork: "tron-mainnet",
  sunswapV2: { factory: "TKWJdrQkqHisa1X8HUdHEfREvTzw4pMAaY", router: "TNJVzGqKBWkJxJB5XYSqGAwUTV15U24pPq" },
  quotes: [
    { address: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", decimals: 6, role: "stable" }, // USDT
    { address: "TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR", decimals: 6, role: "wrapped-native" }, // WTRX
  ],
  commonTokens: [
    "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", // USDT
    "TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8", // USDC
    "TXDk8mbtRbXeYuMNS83CfKPaYYT8XWv9Hz", // USDD
    "TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR", // WTRX
    "TAFjULxiVgT4qWk6UZwjqwZXTSaGaqnVp4", // BTT
    "TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9", // JST
    "TSSMHYeV2uE9qYH95DqyoCuNCzEL1NvU3S", // SUN
    "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7", // WIN
    "TUpMhErZL2fhh4sVNULAbNKLokS4GjC1F4", // TUSD
    "TU3kjFuhtEo42tsCBtfYUAZxoqQ4yuSLQ5", // sTRX
  ],
  capabilities: {
    lookup: true,
    nativeBalance: true,
    tokenBalances: true,
    tokenSecurity: false,
    approvals: true,
    activity: false,
    fees: false,
    simulate: false,
    revoke: false,
  },
  // Not shown anywhere until its pages are built and checked (step 1 parts B–E).
  status: "planned",
};

/** A network of any family. */
export type Network = ChainConfig | TronChainConfig;
export type NetworkKey = ChainKey | "tron";
