/**
 * Add Network / Add Token (X-03): asks the person's wallet to add (or select) a network, or to show a token.
 * Only `wallet_switchEthereumChain`, `wallet_addEthereumChain` and `wallet_watchAsset` are used: none of them signs,
 * sends or grants anything, and each opens the wallet's own confirmation. They run only when the person clicks a
 * button. The network details come from CRYPY's chain list (free public nodes), never from the page or the user.
 */
import type { ChainConfig } from "@/config/chains";

/** What adding a network needs (a site chain, or a Token Creator test network). */
export type AddableChain = Pick<ChainConfig, "evmChainId" | "name" | "nativeSymbol" | "nativeDecimals" | "explorer"> & {
  publicRpcUrls: readonly string[];
  /** The coin's full name (Add Network's public list); the symbol is used when absent. */
  nativeName?: string;
};

export type Eip1193Request = (args: { method: string; params?: unknown }) => Promise<unknown>;

export type WalletAddOutcome =
  /** Added (network or token). */
  | { status: "added" }
  /** The network was already in the wallet; it is now the selected one. */
  | { status: "already" }
  | { status: "rejected" }
  /** The wallet doesn't support this request (some mobile wallets). */
  | { status: "unsupported" }
  | { status: "failed" };

export interface TokenToAdd {
  address: string;
  symbol: string;
  decimals: number;
}

/** MetaMask's limit; longer symbols are refused by the wallet. */
export const MAX_WATCH_SYMBOL = 11;

function codeOf(error: unknown): number | undefined {
  const e = error as { code?: unknown; cause?: { code?: unknown }; data?: { originalError?: { code?: unknown } } };
  for (const c of [e?.code, e?.cause?.code, e?.data?.originalError?.code]) if (typeof c === "number") return c;
  return undefined;
}

function failure(error: unknown): WalletAddOutcome {
  const code = codeOf(error);
  if (code === 4001) return { status: "rejected" };
  if (code === 4200 || code === -32601) return { status: "unsupported" };
  return { status: "failed" };
}

/** The `wallet_addEthereumChain` parameters for a chain (EIP-3085). */
export function addChainParams(chain: AddableChain) {
  return {
    chainId: `0x${chain.evmChainId.toString(16)}`,
    chainName: chain.name,
    nativeCurrency: {
      name: chain.nativeName ?? chain.nativeSymbol,
      symbol: chain.nativeSymbol,
      decimals: chain.nativeDecimals,
    },
    rpcUrls: chain.publicRpcUrls,
    blockExplorerUrls: [chain.explorer.url],
  };
}

/** How long to wait for the wallet's answer (a phone wallet may never answer a network it can't switch to). */
export const WALLET_ANSWER_MS = 90_000;

/** The wallet's answer, or a "no answer" error after \`ms\`. */
export function withAnswerTimeout<T>(answer: Promise<T>, ms = WALLET_ANSWER_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("wallet: no answer")), ms);
  });
  return Promise.race([answer, timeout]).finally(() => clearTimeout(timer));
}

/** Selects the network in the wallet, adding it first when the wallet doesn't know it (error 4902). */
export async function addNetworkVia(
  request: Eip1193Request,
  chain: AddableChain,
  ms = WALLET_ANSWER_MS,
): Promise<WalletAddOutcome> {
  const chainId = `0x${chain.evmChainId.toString(16)}`;
  try {
    await withAnswerTimeout(request({ method: "wallet_switchEthereumChain", params: [{ chainId }] }), ms);
    return { status: "already" };
  } catch (error) {
    // 4902: unknown network. Some wallets report it inside the error, or as -32603 with the same meaning.
    const code = codeOf(error);
    const unknownChain =
      code === 4902 || (code === -32603 && /unrecognized|not added|unknown chain/i.test(String(error)));
    if (!unknownChain) return failure(error);
  }
  try {
    await withAnswerTimeout(request({ method: "wallet_addEthereumChain", params: [addChainParams(chain)] }), ms);
    return { status: "added" };
  } catch (error) {
    return failure(error);
  }
}

/** Shows a token in the wallet (EIP-747). The wallet adds it to its selected network, so that is switched first. */
export async function addTokenVia(
  request: Eip1193Request,
  chain: AddableChain,
  token: TokenToAdd,
): Promise<WalletAddOutcome> {
  const network = await addNetworkVia(request, chain);
  if (network.status !== "added" && network.status !== "already") return network;
  try {
    const added = await withAnswerTimeout(
      request({
        method: "wallet_watchAsset",
        params: {
          type: "ERC20",
          options: {
            address: token.address,
            symbol: token.symbol.slice(0, MAX_WATCH_SYMBOL),
            decimals: token.decimals,
          },
        },
      }),
    );
    return added === false ? { status: "rejected" } : { status: "added" };
  } catch (error) {
    return failure(error);
  }
}

/** A browser wallet injected into the page (MetaMask, Trust Wallet's browser…), when there is one. */
export function injectedRequest(): Eip1193Request | null {
  const ethereum = (globalThis as { ethereum?: { request?: Eip1193Request } }).ethereum;
  return typeof ethereum?.request === "function" ? ethereum.request.bind(ethereum) : null;
}
