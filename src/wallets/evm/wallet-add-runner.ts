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

async function connectedRequest(config: Config): Promise<Eip1193Request | null> {
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.connector) return null;
  const provider = (await connection.connector.getProvider()) as { request?: Eip1193Request } | undefined;
  return typeof provider?.request === "function" ? provider.request.bind(provider) : null;
}

export async function runAddNetwork(config: Config, chainId: number): Promise<WalletAddOutcome | null> {
  const chain = addable(chainId);
  const request = chain ? await connectedRequest(config) : null;
  return request && chain ? addNetworkVia(request, chain) : null;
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
