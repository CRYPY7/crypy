import "server-only";
import { type PublicClient, createPublicClient, fallback, http } from "viem";
import { arbitrumSepolia, baseSepolia, bscTestnet, polygonAmoy, sepolia } from "viem/chains";
import { type ChainConfig, type ChainKey, getChain } from "@/config/chains";
import { PAY_CONFIRMATIONS } from "@/config/payments";
import {
  TOKEN_CREATOR_CHAINS,
  TOKEN_CREATOR_MORE_CHAINS,
  TOKEN_CREATOR_TESTNETS,
  type TcChainKey,
  type TestnetKey,
  tcChainVisible,
  testnetConfig,
} from "@/config/token-creator";
import { getEvmClient, logsClient } from "@/server/chains/evm/providers";
import { serverEnv } from "@/server/env";

/**
 * The networks the Token Creator and Token Lock work on, server side. Mainnets are the site's own chains (provider
 * rotation, budgets). The test networks (config/token-creator.ts) exist only when TOKEN_CREATOR_TESTNETS=on: with the
 * setting off, `tcChain` returns null for them, so every page, API and worker round of these two tools ignores them.
 * Test networks are read through their free public RPCs, outside the site's provider rotation and budgets, and never
 * reach any other tool (prices, portfolio, search, scanners).
 */
export interface TcChain {
  key: TcChainKey;
  evmChainId: number;
  nativeSymbol: string;
  nativeDecimals: number;
  explorer: { name: string; url: string };
  testnet: boolean;
  /** Blocks to wait before the worker reads events. */
  confirmations: number;
  /** The site chain (null on a test network). */
  config: ChainConfig | null;
}

/** Every main network these tools know; a TC-2 network is used only once deployed there (`tcChainVisible`). */
const ALL_MAINNETS: readonly ChainKey[] = [...TOKEN_CREATOR_CHAINS, ...TOKEN_CREATOR_MORE_CHAINS];

export function testnetsOn(): boolean {
  return serverEnv.TOKEN_CREATOR_TESTNETS === "on";
}

export function tcChain(key: string): TcChain | null {
  const testnet = testnetConfig(key);
  if (testnet) {
    if (!testnetsOn() || !tcChainVisible(testnet.key)) return null;
    return {
      key: testnet.key,
      evmChainId: testnet.evmChainId,
      nativeSymbol: testnet.nativeSymbol,
      nativeDecimals: testnet.nativeDecimals,
      explorer: testnet.explorer,
      testnet: true,
      confirmations: 3,
      config: null,
    };
  }
  const chain = getChain(key);
  if (!chain || !ALL_MAINNETS.includes(chain.key) || !tcChainVisible(chain.key)) return null;
  return {
    key: chain.key,
    evmChainId: chain.evmChainId,
    nativeSymbol: chain.nativeSymbol,
    nativeDecimals: chain.nativeDecimals,
    explorer: chain.explorer,
    testnet: false,
    confirmations: PAY_CONFIRMATIONS[chain.key] ?? 5,
    config: chain,
  };
}

/** The networks shown in the Token Creator and Token Lock, mainnets first; test networks only when switched on. */
export function tcChainKeys(): TcChainKey[] {
  return [...ALL_MAINNETS, ...(testnetsOn() ? TOKEN_CREATOR_TESTNETS.map((t) => t.key) : [])].filter(tcChainVisible);
}

const viemTestnets = {
  "bsc-testnet": bscTestnet,
  sepolia,
  "base-sepolia": baseSepolia,
  "arbitrum-sepolia": arbitrumSepolia,
  "polygon-amoy": polygonAmoy,
} as const;
const testnetClients = new Map<TestnetKey, PublicClient>();

function testnetClient(key: TestnetKey): PublicClient {
  let client = testnetClients.get(key);
  if (!client) {
    const urls = testnetConfig(key)!.publicRpcUrls;
    client = createPublicClient({
      chain: viemTestnets[key],
      batch: { multicall: true },
      transport: fallback(urls.map((url) => http(url, { timeout: 10_000, retryCount: 1 }))),
    }) as PublicClient;
    testnetClients.set(key, client);
  }
  return client;
}

/** A read client for the network (the site's provider rotation on mainnets). */
export function tcClient(chain: TcChain): PublicClient {
  return chain.config ? getEvmClient(chain.config) : testnetClient(chain.key as TestnetKey);
}

/** A client for wide eth_getLogs searches (the worker). */
export function tcLogsClient(chain: TcChain): PublicClient {
  return chain.config ? logsClient(chain.config) : testnetClient(chain.key as TestnetKey);
}

/** A network's display name: the site's chain name, or the Token Creator's own test network name. */
export function tcChainName(t: (key: string) => string, key: string): string {
  return testnetConfig(key) ? t(`tools.token-creator.testnets.${key}`) : t(`chains.${key}`);
}

/** Names for every network these tools may list (labels only; whether one is in use is `tcChain`'s decision). */
export function tcChainNames(t: (key: string) => string): Record<string, string> {
  return Object.fromEntries(
    [...ALL_MAINNETS, ...TOKEN_CREATOR_TESTNETS.map((n) => n.key)].map((key) => [key, tcChainName(t, key)]),
  );
}

/** An explorer link on the network (same paths as the EVM adapter's explorerUrl). */
export function tcExplorerLink(chain: TcChain, kind: "address" | "tx" | "token", id: string): string {
  return `${chain.explorer.url}/${kind}/${id}`;
}

/** The logo for a network (/public/chains): a test network shows its mainnet's logo. */
export function tcChainIcon(key: string): string {
  return testnetConfig(key)?.mainnet ?? key;
}

/** Logos for every network these tools may list. */
export function tcChainIcons(): Record<string, string> {
  return Object.fromEntries(
    [...ALL_MAINNETS, ...TOKEN_CREATOR_TESTNETS.map((n) => n.key)].map((key) => [key, tcChainIcon(key)]),
  );
}
