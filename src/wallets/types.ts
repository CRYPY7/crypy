import type { PayQuote } from "./evm/payment";
import type { TokenToAdd, WalletAddOutcome } from "./evm/wallet-add";
/** Wallet state shared with the whole app. Family-neutral so Tron/Solana wallets can join later. */
export interface WalletState {
  status: "disconnected" | "connecting" | "reconnecting" | "connected";
  family?: "evm";
  address?: string;
  /** EVM chain id of the wallet's current network. */
  chainId?: number;
  walletName?: string;
}

export interface WalletStrings {
  connect: string;
  connecting: string;
  title: string;
  intro: string;
  detected: string;
  noneDetected: string;
  walletConnect: string;
  walletConnectUnavailable: string;
  scanQr: string;
  /** Contains "{wallet}". */
  openIn: string;
  copyLink: string;
  back: string;
  connectedAs: string;
  network: string;
  unsupportedNetwork: string;
  viewMyAddress: string;
  disconnect: string;
  /** Shown instead of "Disconnect" while the wallet is also signed in to CRYPY. */
  disconnectSignOut: string;
  signOutNote: string;
  close: string;
  rejected: string;
  failed: string;
  chains: Record<number, string>;
  /** Link to the "Plan and usage" page, with the plan's badge. */
  planUsage: string;
  tiers: Record<"visitor" | "free" | "pro", string>;
  /** {credits} */
  credits: string;
}

/** Remembered only so a returning user is reconnected silently; holds no keys or addresses. */
export const WALLET_FLAG_KEY = "crypy.wallet.used";

/** One approval to revoke. `owner` is the wallet that gave it; only that wallet can revoke it. */
export interface RevokeRequest {
  chainId: number;
  owner: string;
  kind: "token" | "nft-all" | "nft-one" | "permit2";
  /** Token or NFT collection contract. */
  token: string;
  spender: string;
  /** kind "permit2" only: the Permit2 contract that holds the allowance (Uniswap's or PancakeSwap's). */
  permit2?: string;
  /** kind "nft-one" only: the approved item's id (decimal string). */
  tokenId?: string;
}

export type RevokeStep = "checking" | "switching" | "testing" | "confirm" | "pending" | "verifying";

export type RevokeOutcome =
  | { status: "revoked"; hash: string; block: string; feePaid: string | null; cleared: boolean }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "rejected" }
  | { status: "test-failed" }
  | { status: "failed"; hash?: string };

/** A preview of the exact transaction, shown before the wallet opens. */
export interface RevokePreview {
  to: string;
  /** e.g. "approve(0x9f3c…, 0)". */
  call: string;
  /** Estimated network fee in the chain's coin (decimal string), when the wallet's node answered. */
  fee: string | null;
  /** The exact transaction was tested first (eth_call) and succeeded. */
  tested: boolean;
}

/** Wallet actions, available once the wallet runtime has loaded. Only these may ask the wallet for anything. */
export interface WalletActions {
  previewRevoke(request: RevokeRequest): Promise<RevokePreview>;
  revoke(request: RevokeRequest, onStep: (step: RevokeStep) => void): Promise<RevokeOutcome>;
  /** M8: sign in with a signed message (sign-in-runner.ts). Runs only when the person clicks "Sign in". */
  signIn(): Promise<SignInOutcome>;
  /** X-03: select or add a network in the connected wallet; null when no wallet is connected. Nothing is signed. */
  addNetwork(chainId: number): Promise<WalletAddOutcome | null>;
  /** X-03: show a token in the connected wallet; null when no wallet is connected. Nothing is signed. */
  addToken(chainId: number, token: TokenToAdd): Promise<WalletAddOutcome | null>;
  /** X-26: pay a CRYPY quote from the connected wallet (pay-runner.ts). Runs only when the person clicks "Pay". */
  pay(quote: PayQuote): Promise<PayOutcome>;
  /** X-27: can the connected wallet run several calls in one confirmation on this chain? Nothing is signed. */
  batchSupport(chainId: number): Promise<"atomic" | "none">;
  /** X-27: several revokes in one confirmation, plus the fee unless Pro (batch-revoke-runner.ts). On click only. */
  batchRevoke(
    requests: RevokeRequest[],
    fee: PayQuote | null,
    onStep: (step: RevokeStep) => void,
  ): Promise<BatchRevokeOutcome>;
}

export type BatchRevokeOutcome =
  | { status: "revoked"; hash: string; block: string; cleared: boolean[] }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "unsupported" }
  | { status: "rejected" }
  | { status: "test-failed"; index: number }
  | { status: "failed"; hash?: string };

export type PayOutcome =
  | { status: "sent"; hash: string }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "rejected" }
  | { status: "failed" };

export type SignInOutcome =
  | { status: "signed-in"; address: string }
  | { status: "no-wallet" | "unsupported-chain" | "rejected" | "rate-limited" | "failed" };
