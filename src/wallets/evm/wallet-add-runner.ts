/**
 * Add Network / Add Token through the connected wallet (X-03), for wallets that aren't injected into the page
 * (WalletConnect on a phone). Same requests as wallet-add.ts; nothing is signed or sent.
 */
import type { Config } from "wagmi";
import { getConnection } from "wagmi/actions";
import { getChainByEvmId } from "@/config/chains";
import { TOKEN_CREATOR_TESTNETS } from "@/config/token-creator";
import {
  type AddableChain,
  type Eip1193Request,
  type TokenToAdd,
  type WalletAddOutcome,
  addNetworkVia,
  addTokenVia,
} from "./wallet-add";

/** A site chain, or a Token Creator test network (only its pages ever ask for one). */
const addable = (chainId: number): AddableChain | undefined =>
  getChainByEvmId(chainId) ?? TOKEN_CREATOR_TESTNETS.find((t) => t.evmChainId === chainId);

interface ConnectedProvider {
  request?: Eip1193Request;
  /** WalletConnect: the session the wallet app approved, with the networks it allowed. */
  session?: { namespaces?: Record<string, { chains?: string[] }> };
}

async function connectedProvider(config: Config): Promise<ConnectedProvider | null> {
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.connector) return null;
  const provider = (await connection.connector.getProvider()) as ConnectedProvider | undefined;
  return typeof provider?.request === "function" ? provider : null;
}

async function connectedRequest(config: Config): Promise<Eip1193Request | null> {
  const provider = await connectedProvider(config);
  return provider?.request ? provider.request.bind(provider) : null;
}

/**
 * A WalletConnect wallet app (a phone) approves the networks it supports when it connects; CRYPY asks for all of them
 * as optional. A network it didn't approve can't be switched to from the site (the request fails or never answers):
 * Trust Wallet on a phone, for example, doesn't approve BNB Chain Testnet or Sepolia. False only when the session
 * lists its networks and this one isn't among them; browser wallets have no session and are asked as usual.
 */
export function sessionAllows(provider: ConnectedProvider | null, chainId: number): boolean {
  const chains = provider?.session?.namespaces?.eip155?.chains;
  return !Array.isArray(chains) || chains.includes(`eip155:${chainId}`);
}

/**
 * `custom`: a network from Add Network's public list (task 7), with the node the person chose after it was checked.
 * Without it, only a CRYPY network or a Token Creator test network can be added.
 */
export async function runAddNetwork(
  config: Config,
  chainId: number,
  custom?: AddableChain,
): Promise<WalletAddOutcome | null> {
  const chain = custom && custom.evmChainId === chainId ? custom : addable(chainId);
  const provider = chain ? await connectedProvider(config) : null;
  if (!provider?.request || !chain) return null;
  if (!sessionAllows(provider, chainId)) return { status: "unsupported" };
  return addNetworkVia(provider.request.bind(provider), chain);
}

export async function runAddToken(
  config: Config,
  chainId: number,
  token: TokenToAdd,
): Promise<WalletAddOutcome | null> {
  const chain = addable(chainId);
  const request = chain ? await connectedRequest(config) : null;
  return request && chain ? addTokenVia(request, chain, token) : null;
}
