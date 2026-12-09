import type { PayQuote } from "./evm/payment";
import type { AddableChain, TokenToAdd, WalletAddOutcome } from "./evm/wallet-add";
import type { CreateArgs } from "@/lib/token-creator/form";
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
  /** While a sign-in message waits in the wallet. */
  signWait: { hint: string; cancel: string; noAnswer: string };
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
  /** hash: null when the chain showed the result but the wallet's answer never arrived. */
  | { status: "revoked"; hash: string | null; block: string; feePaid: string | null; cleared: boolean }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "rejected" }
  | { status: "test-failed" }
  | { status: "failed"; hash?: string; reason?: "slow" };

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
  signIn(signal?: AbortSignal): Promise<SignInOutcome>;
  /** X-03: select or add a network in the connected wallet; null when no wallet is connected. Nothing is signed. */
  addNetwork(chainId: number, chain?: AddableChain): Promise<WalletAddOutcome | null>;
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
  /** Token Creator: test the exact creation (eth_call) and estimate gas. Nothing is signed. */
  previewCreateToken(order: CreateOrder): Promise<CreatePreview>;
  /** Token Creator: one transaction to the CRYPY factory (create-token-runner.ts). On click only. */
  createToken(order: CreateOrder, onStep: (step: CreateStep) => void): Promise<CreateOutcome>;
  /** Token Creator next steps: mark the pool, open trading or renounce, on the token just created. On click only. */
  tokenOwnerAction(action: TokenOwnerAction, onStep: (step: CreateStep) => void): Promise<OwnerActionOutcome>;
  /** Token Lock: read the allowance and fee, and test what can be tested now. Nothing is signed. */
  previewLock(order: LockOrder): Promise<LockPreview>;
  /** Token Lock: approve the exact amount (if needed), then create the lock (token-lock-runner.ts). On click only. */
  createLock(order: LockOrder, onStep: (step: LockStep) => void): Promise<LockOutcome>;
  /** Token Lock owner actions: withdraw, make longer, move to another wallet. On click only. */
  lockAction(action: LockAction, onStep: (step: CreateStep) => void): Promise<OwnerActionOutcome>;
  /** Add liquidity (TC-3): the pool, balances and token rules, read from the network. Nothing is signed. */
  liquidityState(request: LiquidityRequest): Promise<LiquidityState>;
  /** Add liquidity: test what can be tested now (approvals still needed, or the deposit itself). Nothing is signed. */
  previewAddLiquidity(order: LiquidityOrder): Promise<LiquidityPreview>;
  /** Add liquidity: exact approvals (if needed), then the router's addLiquidity (add-liquidity-runner.ts). On click only. */
  addLiquidity(order: LiquidityOrder, onStep: (step: LiquidityStep) => void): Promise<LiquidityOutcome>;
  /** Remove liquidity (TC-3 part 2): the pool plus the wallet's LP tokens, allowance and locked LP. Nothing is signed. */
  removalState(request: LiquidityRequest): Promise<RemovalState>;
  /** Remove liquidity: test the LP approval or the removal itself. Nothing is signed. */
  previewRemoveLiquidity(order: RemovalOrder): Promise<RemovalPreview>;
  /** Remove liquidity: exact LP approval (if needed), then the router's removeLiquidity (remove-liquidity-runner.ts). */
  removeLiquidity(order: RemovalOrder, onStep: (step: RemovalStep) => void): Promise<RemovalOutcome>;
  /** Contract Reader Write tab: the wallet's coin and token balance (for "Max"). Nothing is signed. */
  writeBalances(chainId: number, owner: string, token: string | null): Promise<WriteBalances>;
  /** Contract Reader Write tab: ask the wallet to switch network. Nothing is signed. */
  switchNetwork(chainId: number): Promise<boolean>;
  /**
   * Contract Reader Write tab (contract-write-runner.ts): sends exactly the transaction CRYPY tested and the person
   * reviewed, after checking it again. On click of "Confirm in wallet" only.
   */
  contractWrite(
    request: ContractWriteRequest,
    onStep: (step: ContractWriteStep) => void,
  ): Promise<ContractWriteOutcome>;
}

export interface WriteBalances {
  /** Smallest units; null when unreadable. */
  native: string | null;
  token: string | null;
  /** The network's current gas price (wei), to keep some coin back for the fee. */
  gasPrice: string | null;
}

/** The tested transaction plus what it was built from, so the runner can build it again and compare. */
export interface ContractWriteRequest {
  chainId: number;
  from: string;
  to: string;
  data: string;
  /** Smallest unit of the network's coin. */
  value: string;
  /** The ABI entry of the function, and its arguments in the form the server accepted (numbers as strings). */
  fn: unknown;
  args: unknown[];
}

export type ContractWriteStep = "checking" | "switching" | "testing" | "confirm" | "pending";

export type ContractWriteOutcome =
  | {
      status: "sent";
      hash: string | null;
      block: string | null;
      feePaid: string | null;
      /** The receipt's logs from this contract, for decoding with its events. */
      logs: { address: string; topics: string[]; data: string; logIndex: number }[];
    }
  | {
      status: "wrong-account" | "wrong-network" | "changed" | "test-failed" | "rejected" | "reverted" | "failed";
      hash?: string;
      reason?: string;
    };

/** Which pool to read: a token and a pair coin ("native" or a stablecoin's address) on one exchange. */
export interface LiquidityRequest {
  chainId: number;
  /** DexOption id with a checked router (lib/token-creator/onchain.ts). */
  dexId: string;
  token: string;
  /** "native" for the network's coin (the router wraps it), else a configured stablecoin. */
  pair: string;
  /** The connected wallet, when there is one (balances, allowances and token rules are read for it). */
  account: string | null;
}

export interface LiquidityState {
  status: "ok" | "not-a-token" | "unsupported" | "unreachable";
  /** The pool's address (fixed in advance by CREATE2) and whether it holds liquidity. */
  pool: string | null;
  exists: boolean;
  /** Raw units, decimal strings, in the order (token, pair coin); "0" for a new pool. */
  tokenReserve: string;
  pairReserve: string;
  totalSupply: string;
  /** The token's total supply (raw), for the market value at the starting price. */
  token: { symbol: string; decimals: number; totalSupply: string } | null;
  pairCoin: { symbol: string; decimals: number };
  /** For the connected wallet (null without one). */
  balances: { token: string; pair: string } | null;
  /** Rules of CRYPY-style tax tokens, when the token has them (null for plain tokens). */
  rules: {
    exempt: boolean;
    tradingOpen: boolean;
    poolMarked: boolean;
    sellTaxBps: number;
    maxTx: string;
  } | null;
}

/** One deposit: exact amounts (raw units) and the minimums from the slippage, worked out by lib/liquidity/v2.ts. */
export interface LiquidityOrder {
  chainId: number;
  dexId: string;
  account: string;
  token: string;
  pair: string;
  tokenAmount: string;
  pairAmount: string;
  tokenMin: string;
  pairMin: string;
  /** Unix seconds; the router refuses the transaction after it. */
  deadline: number;
}

export type LiquidityStep = CreateStep | "approve" | "approvePair" | "approving" | "approveWait";

export interface LiquidityPreview {
  /** The deposit itself was tested (only possible once both allowances cover it). */
  tested: boolean;
  /** Approvals still needed: the token, and the pair coin when it is a stablecoin. */
  approvals: ("token" | "pair")[];
  gasCost: string | null;
  reason: string | null;
}

export type LiquidityOutcome =
  | { status: "added"; hash: string; pool: string; liquidity: string | null }
  | { status: "sent"; hash: string }
  | { status: CreateFailure; hash?: string; reason?: string };

/** The pool as for adding, plus the connected wallet's LP tokens. */
export interface RemovalState extends LiquidityState {
  /** For the connected wallet (null without one): LP held, the router's LP allowance, LP held for it by CRYPY's lock. */
  lp: {
    balance: string;
    allowance: string;
    /** LP tokens still in the wallet's CRYPY locks for this pool (raw), and how much of that can be withdrawn now. */
    locked: string;
    withdrawable: string;
  } | null;
}

/** One removal: the exact LP amount and the least of each side the pool may pay (slippage), raw units. */
export interface RemovalOrder {
  chainId: number;
  dexId: string;
  account: string;
  token: string;
  /** "native" (the router unwraps the coin) or a configured stablecoin. */
  pair: string;
  liquidity: string;
  tokenMin: string;
  pairMin: string;
  /** Unix seconds; the router refuses the transaction after it. */
  deadline: number;
  /**
   * The network's coin pool of a token that takes a fee on transfers: the router's
   * removeLiquidityETHSupportingFeeOnTransferTokens (it forwards what it actually received).
   */
  feeOnTransfer: boolean;
}

export type RemovalStep = CreateStep | "approve" | "approveWait";

export interface RemovalPreview {
  tested: boolean;
  /** The router still needs an LP approval (exact amount). */
  approve: boolean;
  gasCost: string | null;
  reason: string | null;
}

export type RemovalOutcome =
  | { status: "removed"; hash: string; pool: string; token: string | null; pair: string | null }
  | { status: "sent"; hash: string }
  | { status: CreateFailure; hash?: string; reason?: string };

/** One lock: token, exact amount (raw units), withdrawal wallet, unlock times, fee read from the contract. */
export interface LockOrder {
  chainId: number;
  /** The wallet that locks (and pays). */
  creator: string;
  token: string;
  /** Raw token units, decimal string. */
  amount: string;
  /** Withdrawal wallet. */
  owner: string;
  /** Unix seconds; equal for a lock that unlocks all at once. */
  startTime: number;
  endTime: number;
  /** The lock contract's fee in wei (decimal string). */
  fee: string;
  pass: { fee: string; nonce: string; expiry: string; signature: string } | null;
}

export type LockStep = CreateStep | "approve" | "approving" | "approveWait";

export interface LockPreview {
  /** The lock call itself was tested (only possible once the allowance covers the amount). */
  tested: boolean;
  /** The approval for the exact amount is still needed. */
  needsApproval: boolean;
  fee: string | null;
  gasCost: string | null;
  reason: string | null;
  /** The wallet's coin balance (wei), read first; set when it is below the fee ("insufficient-funds"). */
  balance?: string | null;
  /** What the transaction sends (wei): the fee, or the Pro fee with a pass; set with \`balance\`. */
  need?: string | null;
}

export type LockOutcome =
  | { status: "locked"; hash: string; lockId: string }
  | { status: "sent"; hash: string }
  | { status: CreateFailure; hash?: string; reason?: string };

export interface LockAction {
  chainId: number;
  lockId: string;
  /** The lock's owner (checked against the contract before anything is sent). */
  owner: string;
  action: "withdraw" | "extendLock" | "transferLock";
  /** extendLock: new unix seconds. */
  startTime?: number;
  endTime?: number;
  /** transferLock: the new withdrawal wallet. */
  newOwner?: string;
}

/** One Token Creator order: the exact arguments, the network, the fee read from the factory and an optional Pro pass. */
export interface CreateOrder {
  chainId: number;
  creator: string;
  args: CreateArgs;
  /** 32-byte hex chosen in the browser; with the arguments it fixes the token's address in advance. */
  salt: string;
  /** The factory's fee in wei (decimal string), as read from the factory. */
  fee: string;
  /** A Pro discount pass from CRYPY's server (decimal strings, 65-byte signature), or null. */
  pass: { fee: string; nonce: string; expiry: string; signature: string } | null;
}

export type CreateStep = "checking" | "switching" | "testing" | "confirm" | "pending";

export type CreateFailure =
  "wrong-account" | "wrong-network" | "rejected" | "test-failed" | "insufficient-funds" | "failed" | "reverted";

export interface CreatePreview {
  /** The exact transaction was tested (eth_call) and would succeed. */
  tested: boolean;
  /** The token address it will create (from the factory), when tested. */
  token: string | null;
  /** The factory's fee right now (wei). */
  fee: string | null;
  /** Estimated network fee in wei, when the node answered. */
  gasCost: string | null;
  /** The contract's error name when the test failed (e.g. "WrongFee", "CreationIsPaused"), or a CRYPY code. */
  reason: string | null;
  /** The wallet's coin balance (wei), read first; set when it is below the fee ("insufficient-funds"). */
  balance?: string | null;
  /** What the transaction sends (wei): the fee, or the Pro fee with a pass; set with \`balance\`. */
  need?: string | null;
}

export type CreateOutcome =
  | { status: "created"; hash: string; token: string; block: string }
  | { status: "sent"; hash: string }
  | { status: CreateFailure; hash?: string; reason?: string };

export interface TokenOwnerAction {
  chainId: number;
  token: string;
  /** The wallet that owns the token (checked against the token before anything is sent). */
  owner: string;
  action: "setPool" | "openTrading" | "renounceOwnership";
  /** setPool only. */
  pool?: string;
}

export type OwnerActionOutcome =
  /** hash: null when the chain showed the result but the wallet's answer never arrived. */
  { status: "done"; hash: string | null } | { status: CreateFailure | "not-owner"; hash?: string; reason?: string };

export type BatchRevokeOutcome =
  /** hash: null when the chain showed the result but the wallet's answer never arrived. */
  | { status: "revoked"; hash: string | null; block: string; cleared: boolean[] }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "unsupported" }
  | { status: "rejected" }
  | { status: "test-failed"; index: number }
  | { status: "failed"; hash?: string; reason?: "slow" };

export type PayOutcome =
  | { status: "sent"; hash: string }
  /** The wallet's answer didn't arrive: the person may have paid; the page asks for the transaction hash. */
  | { status: "no-answer" }
  | { status: "wrong-account"; connected: string | null }
  | { status: "wrong-network" }
  | { status: "rejected" }
  | { status: "failed" };

export type SignInOutcome =
  | { status: "signed-in"; address: string }
  | { status: "no-wallet" | "unsupported-chain" | "rejected" | "rate-limited" | "failed" }
  /** The wallet's answer didn't arrive in time (phone wallets can lose it), or the person pressed Cancel. */
  | { status: "no-answer" | "cancelled" };
