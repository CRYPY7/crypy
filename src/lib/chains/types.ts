import type { TimelockInfo } from "@/lib/timelock/types";
import type { ContactContractFacts } from "@/lib/activity/contact-contracts";
import type { ChainActivity, Transfer } from "@/lib/activity/types";
import type { ApprovalsFacts, ApprovalLead } from "@/lib/approvals/types";
import type { GasFacts } from "@/lib/gas/compute";
import type { ControlHistory } from "@/lib/security/control-history";
import type { MintHistory } from "@/lib/security/mints";
import type { LargeTransfers } from "@/lib/security/large-transfers";
import type { V4Pools } from "@/lib/security/v4-pools";
import type { CurvePools } from "@/lib/security/curve-pools";
import type { BalancerPools } from "@/lib/security/balancer-pools";
import type { DeployerInfo } from "@/lib/security/deployer";
import type { CodeFingerprint } from "@/lib/security/code-fingerprint";
import type { StatementMovement, StatementSentTx } from "@/lib/statement/compute";
import type { SafeInfo } from "@/lib/safe/types";
import type { TokenSecurityFacts } from "@/lib/security/types";
import type { ChainConfig, ChainFamily, ChainKey } from "@/config/chains";
import type { Network, NetworkKey } from "@/config/tron";

/** Token amount without precision loss: raw integer as a string + decimals. */
export interface Amount {
  raw: string;
  decimals: number;
}

/** Balances at one past block (F-095): raw amounts, tokens keyed by lower-case address (only those held). */
export interface BalancesAtBlock {
  native: bigint | null;
  tokens: Map<string, bigint>;
}

/** A wallet's transfers for realized profit and loss (F-097). */
export interface StatementLimits {
  /** Most movements read; a longer period is cut at the last fully read block. */
  maxTransfers: number;
  /** Most unlisted (failed) transactions searched for: each takes about 20 old-state reads. */
  maxRecovered: number;
  /** Stops the reading between steps (the person cancelled). */
  signal?: AbortSignal;
  /** Called as each part begins, for the progress list. */
  onStep?: (step: "balances" | "fees", found?: number) => void;
}

/** What a statement is calculated from (lib/statement/compute.ts). */
export interface StatementData {
  movements: StatementMovement[];
  sent: StatementSentTx[];
  opening: bigint | null;
  /** Balance at `coveredTo`. */
  closing: bigint | null;
  coveredTo: bigint;
  movementsComplete: boolean;
  missingTxs: number;
}

export interface WalletTransfers {
  transfers: Omit<Transfer, "valueNowUsd">[];
  /** False when the index had more pages than were read (later transfers are missing). */
  complete: boolean;
  /** Coins moved by contracts (e.g. a token sold for the chain's coin) are included on this chain. */
  internalIncluded: boolean;
}

export interface MovedToken {
  /** Lower-case contract address. */
  address: string;
  decimals: number | null;
}

/** Prices read at one past block (foundation A), keyed by lower-case token address. */
export interface PricesAtBlock {
  native: { usd: number; source: string } | null;
  tokens: Map<string, { usd: number; source: string }>;
}

export interface TokenInfo {
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: Amount;
}

export type AddressKind = "account" | "token" | "contract";

/** `K`: EVM code sees EVM keys only; family-agnostic code (search) uses `AddressLookup<NetworkKey>`. */
export interface AddressLookup<K extends string = ChainKey> {
  chain: K;
  kind: AddressKind;
  /** Has sent at least one transaction (accounts) — a cheap "has been used" signal. */
  hasActivity: boolean;
  /** EIP-7702: an account that has delegated its code to a contract. */
  delegated?: boolean;
  /** EIP-7702: the contract it delegates to (checksummed), when delegated. */
  delegate?: string;
  token?: TokenInfo;
  /** Native coin balance (ETH, BNB…), read with the lookup. */
  nativeBalance?: Amount;
}

/**
 * Whether an address is in use on a chain: it has code, has sent a transaction or holds the native coin.
 * (A wallet that only ever received tokens counts as unused here; the address page also checks tokens.)
 */
export function isActiveLookup(lookup: AddressLookup<string>): boolean {
  return (
    lookup.kind !== "account" ||
    lookup.hasActivity ||
    Boolean(lookup.delegated) ||
    (lookup.nativeBalance !== undefined && BigInt(lookup.nativeBalance.raw) > 0n)
  );
}

export type TxStatus = "success" | "reverted" | "pending";

export interface TxLookup<K extends string = ChainKey> {
  chain: K;
  hash: string;
  status: TxStatus;
  blockNumber: string | null;
  from: string;
  to: string | null;
}

/** A token or NFT contract seen in a transaction. Text is sanitized; `decimals` is null for NFTs or unreadable contracts. */
export interface TxToken {
  address: string;
  name: string;
  symbol: string;
  decimals: number | null;
}

export type TransferStandard = "erc20" | "erc721" | "erc1155" | "wrap" | "unwrap";

/** One asset movement found in the transaction's event logs. Amounts are raw integers as strings. */
export interface TxTransfer {
  standard: TransferStandard;
  token: string;
  from: string;
  to: string;
  amount: string;
  tokenId?: string;
  /** Position of the event in the receipt (log index). */
  logIndex: number;
}

/** A permission granted or removed by this transaction (from Approval / ApprovalForAll events). */
export interface TxApproval {
  /** "amount": ERC-20 allowance; "all": NFT operator for a whole collection; "nft": one NFT (amount = token id). */
  kind: "amount" | "all" | "nft";
  token: string;
  owner: string;
  spender: string;
  /** Raw amount for "amount"; token id for "nft"; "1"/"0" for "all" (granted / removed). */
  amount: string;
  unlimited: boolean;
  revoke: boolean;
  /** Position of the event in the receipt (log index). */
  logIndex: number;
}

/**
 * A non-token event decoded by its standard shape (pool, router, smart wallet). These are raw facts about what an
 * event says; whether its emitter is trusted (a verified pool, a known router) is decided by the interpreter.
 * Amounts are raw integers as strings.
 */
export type TxProtocolEvent =
  | {
      type: "pool-swap";
      logIndex: number;
      pool: string;
      version: "v2" | "v3";
      sender: string;
      recipient: string;
      /** Amounts going into / out of the pool for token0 and token1 (v3 signed amounts are split the same way). */
      amount0In: string;
      amount1In: string;
      amount0Out: string;
      amount1Out: string;
    }
  | { type: "pool-sync"; logIndex: number; pool: string }
  | { type: "pool-mint"; logIndex: number; pool: string; sender: string; amount0: string; amount1: string }
  | {
      type: "pool-burn";
      logIndex: number;
      pool: string;
      sender: string;
      recipient: string;
      amount0: string;
      amount1: string;
    }
  | {
      type: "router-swapped";
      logIndex: number;
      emitter: string;
      sender: string;
      /** "native" for the 0xEeee… placeholder. */
      tokenIn: string;
      tokenOut: string;
      recipient: string;
      amountIn: string;
      amountOut: string;
    }
  | { type: "router-exchange"; logIndex: number; emitter: string; pair: string; amountOut: string; output: string }
  | { type: "router-client"; logIndex: number; emitter: string; source: string | null }
  | { type: "safe-exec"; logIndex: number; emitter: string; success: boolean }
  | {
      type: "user-op";
      logIndex: number;
      emitter: string;
      sender: string;
      paymaster: string;
      success: boolean;
    }
  /**
   * A lending market's own event (Aave v3 pools, Compound v3 markets), read by its exact signature. Who emitted it is
   * checked against the protocol registry before it is used (F-034).
   */
  | {
      type: "lending";
      logIndex: number;
      emitter: string;
      family: "aave-v3" | "compound-v3";
      action: TxLendingAction;
      /** The token supplied, withdrawn, borrowed or repaid; null for a Compound v3 market's base token. */
      asset: string | null;
      /** Whose position changed. */
      account: string;
      /** Who paid the tokens in or received them. */
      actor: string;
      amount: string;
    }
  /**
   * A bridge's own deposit event (destinations, 2026-12-07): OP Stack standard bridges (ETHBridgeInitiated /
   * ERC20BridgeInitiated) and Across (FundsDeposited). The emitter is checked against the protocol registry before use.
   */
  | {
      type: "bridge-deposit";
      logIndex: number;
      emitter: string;
      family: "op-stack" | "across";
      /** Across: the event's destination chain id; OP Stack: null (the bridge has one destination). */
      destinationChainId: number | null;
      /** Who deposited. */
      sender: string | null;
      /** Recipient on the destination network; null when it isn't an EVM address (e.g. Solana). */
      recipient: string | null;
    }
  /** Seaport's OrderFulfilled: one order filled (F-034). Items are what the event itself lists. */
  | {
      type: "nft-order";
      logIndex: number;
      emitter: string;
      offerer: string;
      recipient: string;
      offer: TxOrderItem[];
      consideration: TxOrderItem[];
    };

export type TxLendingAction =
  | "supply"
  | "withdraw"
  | "borrow"
  | "repay"
  /** Compound v3 base token: the same event is used for a deposit and for paying back a loan. */
  | "supply-or-repay"
  /** Compound v3 base token: the same event is used for a withdrawal and for a new loan. */
  | "withdraw-or-borrow"
  | "supply-collateral"
  | "withdraw-collateral";

export interface TxOrderItem {
  kind: "native" | "erc20" | "erc721" | "erc1155";
  /** Lower-case token contract; "native" for the coin. */
  token: string;
  tokenId: string;
  amount: string;
  /** Consideration items only: who receives it. */
  recipient?: string;
}

/** F-033: the calls inside a batch transaction (Multicall, Universal Router, Safe), decoded from the full input. */
export type TxBatchFormat = "multicall3" | "multicall" | "universal-router" | "safe-multisend" | "safe-call";

export type TxBatchRisk =
  "unlimited-approval" | "approval" | "approval-for-all" | "permit" | "permit2" | "ownership" | "delegatecall";

export interface TxBatchCall {
  index: number;
  /** Contract called; null for Universal Router commands (they run inside the router itself). */
  target: string | null;
  /** Coin value sent with the call (wei). */
  value: string;
  /** Multicall3 / Universal Router: the batch goes on when this call fails. Null when the format has no such flag. */
  allowFailure: boolean | null;
  /** Safe: run as a delegate call (with the Safe's own permissions). */
  delegate: boolean;
  /** Universal Router command byte and its name (null when the command isn't one we know). */
  command: { code: number; name: string | null } | null;
  /** Decoded against CRYPY's known-function list. */
  call: import("@/modules/tools/tx-decoder/decode").DecodeResult | null;
  /** Universal Router command inputs we read (same value shapes as decoded parameters). */
  inputs: import("@/modules/tools/tx-decoder/decode").DecodedParam[] | null;
  /** Unknown to the list but found in the target's verified source (Sourcify). */
  abi: { name: string; signature: string } | null;
  risks: TxBatchRisk[];
  dataBytes: number;
}

export interface TxBatch {
  format: TxBatchFormat;
  /** The Safe that ran the calls (Safe formats). */
  wallet: string | null;
  calls: TxBatchCall[];
  /** Calls in the batch (more than listed when cut). */
  total: number;
  truncated: boolean;
}

/** A liquidity pool seen in the transaction, with how we checked it. */
export interface TxPool {
  address: string;
  version: "v2" | "v3";
  token0: string;
  token1: string;
  /** v3 fee tier; null for v2. */
  fee: number | null;
  /** The factory the pool names; null when it didn't answer. */
  factory: string | null;
  /** Exchange name when the factory is a known deployment. */
  dex: string | null;
  /** True only when that known factory itself lists this pool (getPair / getPool). */
  verified: boolean;
}

/** Spending permission for one token/owner/spender, read from the chain (not from events). Raw integers. */
export interface TxAllowanceRead {
  token: string;
  owner: string;
  spender: string;
  /** Just before this transaction's block; null when the node no longer keeps that state. */
  before: string | null;
  /** Read when the page was built (see TxDetails.checkedAt); null when it couldn't be read. */
  now: string | null;
}

/** Everything the transaction page shows. Plain, serializable data (cached on the server). */
export interface TxDetails extends TxLookup {
  /** Unix seconds of the block, null while pending. */
  timestamp: number | null;
  confirmations: number | null;
  /** The node's "finalized" block includes this transaction; null when the node couldn't say. */
  /** Shown from the last saved reading because the chain couldn't be read now (stabilization S2): its time. */
  savedAt?: string;
  finalized: boolean | null;
  nonce: number;
  /** "legacy" | "eip2930" | "eip1559" | "eip4844" | "eip7702" or the raw type. */
  type: string;
  /** Native coin sent with the transaction (wei). */
  value: string;
  gasLimit: string;
  gasUsed: string | null;
  /** Price actually paid per gas unit (wei). */
  gasPrice: string | null;
  /** gasUsed × gasPrice, plus the L1 data fee on rollups that charge it separately (wei). */
  fee: string | null;
  /** Rollups like Base: the part of the fee paid for posting the transaction to Ethereum (wei); null elsewhere. */
  l1Fee: string | null;
  /** Part of the fee destroyed by the base fee (wei); null when the chain has no base fee. */
  burnt: string | null;
  createdContract: string | null;
  toIsContract: boolean | null;
  input: { bytes: number; preview: string; truncated: boolean };
  /** Decoded call data (see modules/tools/tx-decoder); null for plain coin transfers and contract creation. */
  call: import("@/modules/tools/tx-decoder/decode").DecodeResult | null;
  logCount: number;
  /** Events that aren't standard token events (counted, not interpreted). */
  otherEvents: number;
  transfers: TxTransfer[];
  approvals: TxApproval[];
  /** True when the transaction emitted more events than we read. */
  logsTruncated: boolean;
  tokens: Record<string, TxToken>;
  /** Failed transactions only: the contract's error message, "none" if it gave none, null if it couldn't be read. */
  revertReason: string | null;
  /** Current USD prices (not historical): "native" and lower-case token addresses. */
  prices: Record<string, number>;
  /** USD prices at the transaction's block, when the node still has that state; null otherwise. Never mixed with `prices`. */
  pricesAtTx: Record<string, number> | null;
  /** Technical details for the Advanced view. */
  technical: {
    /** Chain identifier as the chain defines it (EVM chain id). CAIP-2 is on the chain config. */
    chainId: number;
    blockHash: string | null;
    index: number | null;
    /** Base fee of the block (wei); null when the chain has none or the tx is pending. */
    baseFee: string | null;
    /** Effective tip per gas (wei) = price paid − base fee. */
    priorityFee: string | null;
    maxFeePerGas: string | null;
    maxPriorityFeePerGas: string | null;
  };
  /** Every event in the receipt, original order (capped). `data` is shortened for display. */
  events: { index: number; address: string; topics: string[]; data: string; dataBytes: number }[];
  /** Pending only: true when the sender already used this nonce in another transaction (so this one can't confirm). */
  nonceUsed: boolean | null;
  /** Unix ms when the server read this data. */
  checkedAt: number;
  /** Pool, router and smart-wallet events decoded by their standard shapes. */
  protocolEvents: TxProtocolEvent[];
  /** Pools named in protocol events (lower-case keys). */
  pools: Record<string, TxPool>;
  /** Current (and, when available, earlier) allowance for each permission touched by this transaction. */
  allowances: TxAllowanceRead[];
  /**
   * The sender's native balance just before and at the end of the transaction's block (wei), when the node keeps that
   * state. Other transactions in the same block can also change it, so it is shown as a block-level measurement.
   */
  nativeBalance: { address: string; before: string; after: string } | null;
  /** Whether addresses seen in the transaction have code (lower-case keys); only addresses we checked. */
  codes: Record<string, boolean>;
  /** F-033: calls inside a batch transaction; absent or null when it isn't one (or in readings saved before). */
  batch?: TxBatch | null;
}

export interface ChainHead<K extends string = ChainKey> {
  chain: K;
  blockNumber: string;
  latencyMs: number;
}

/** One token held by an address, as read from the chain. `info` is null when the contract didn't answer. */
export interface RawTokenBalance {
  address: string;
  balance: Amount;
  info: { name: string; symbol: string; decimals: number } | null;
}

/**
 * How complete a token list is:
 * full — every token the provider knows for this address;
 * truncated — the address holds more tokens than we list (very large wallets);
 * common-only — only well-known tokens were checked (full list unavailable).
 */
export type BalanceCoverage = "full" | "truncated" | "common-only";

export interface ChainBalances<K extends string = ChainKey> {
  chain: K;
  native: Amount;
  tokens: RawTokenBalance[];
  coverage: BalanceCoverage;
  /** How many token-list entries were read (including zero balances), when a token index was used. */
  checkedEntries?: number;
  /** B-035: the token list is still being read in the background; looking again in a few seconds shows more. */
  completing?: boolean;
}

/** Provider label: "alchemy", a host name such as "ankr.com", or "public:<host>". */
export type ProviderName = string;

/** Health of one data provider. Never includes URLs or keys. */
export interface ProviderCheck {
  name: ProviderName;
  ok: boolean;
  latencyMs?: number;
  notConfigured?: boolean;
}

export interface ParsedAddress {
  /** Canonical form (checksummed for EVM). */
  normalized: string;
  /** true/false when the input carried a checksum (mixed case), null when it did not. */
  checksumValid: boolean | null;
}

/**
 * What every chain family offers (Tron step 1): reading formats, the explorer, and the search lookups. The search
 * resolver needs only this, so a new family plugs into search with one adapter.
 */
export interface BaseFamilyAdapter<C = Network> {
  family: string;
  parseAddress(input: string): ParsedAddress | null;
  parseTxId(input: string): string | null;
  explorerUrl(chain: C, kind: "address" | "tx" | "token", id: string): string;
  getHead(chain: C): Promise<ChainHead<NetworkKey>>;
  lookupAddress(chain: C, address: string): Promise<AddressLookup<NetworkKey>>;
  lookupTransaction(chain: C, hash: string): Promise<TxLookup<NetworkKey> | null>;
}

/**
 * Everything chain-specific lives behind this interface. Pages, services and tools
 * talk only to adapters, so a new blockchain family is one new adapter.
 */
export interface ChainFamilyAdapter {
  family: ChainFamily | string;
  parseAddress(input: string): ParsedAddress | null;
  parseTxId(input: string): string | null;
  explorerUrl(chain: ChainConfig, kind: "address" | "tx" | "token", id: string): string;
  getHead(chain: ChainConfig): Promise<ChainHead>;
  /** Native and token balances (chains with the tokenBalances capability). */
  getBalances?(chain: ChainConfig, address: string): Promise<ChainBalances>;
  /** USD prices for the native coin and tokens (keys: "native" and lower-case token addresses). */
  getUsdPrices?(
    chain: ChainConfig,
    tokens: { address: string; decimals: number }[],
  ): Promise<Map<string, { usd: number }>>;
  /** Optional: tests each configured provider separately (health page). */
  checkProviders?(chain: ChainConfig): Promise<ProviderCheck[]>;
  lookupAddress(chain: ChainConfig, address: string): Promise<AddressLookup>;
  lookupTransaction(chain: ChainConfig, hash: string): Promise<TxLookup | null>;
  /** Full details for the transaction page; null when the chain doesn't know the hash. */
  getTransactionDetails?(chain: ChainConfig, hash: string): Promise<TxDetails | null>;
  /**
   * Approvals the wallet has given on this chain (M6). `heldTokens`: token contracts the wallet holds, used to check
   * common spenders for each of them.
   */
  /** `heldTokens` may still be loading: work that doesn't need it (e.g. outside lists) starts at once. */
  /** `background`: a nice-to-have check (Portfolio badges) that yields outside-source capacity to page reports. */
  getApprovals?(
    chain: ChainConfig,
    owner: string,
    heldTokens: string[] | Promise<string[]>,
    priority?: "page" | "portfolio" | "background",
    /** Approval history leads (places to look), read on-chain like the others. */
    leads?: Promise<ApprovalLead[]>,
    /** Pro only (the caller checks the plan): also search the wallet's whole approval history. */
    fullHistory?: boolean,
  ): Promise<ApprovalsFacts>;
  /**
   * The wallet's transfers on this chain, newest first (M7). `before`: continue from this block (inclusive), or null
   * for the newest page. `heldTokens`: used when only recent activity can be read.
   */
  /** Fee history for the Gas Tracker (M7); chains with the `fees` capability. */
  getGas?(chain: ChainConfig): Promise<GasFacts>;
  /** Cheap hint for "is this address used here": holds any of the chain's well-known tokens. */
  holdsCommonToken?(chain: ChainConfig, address: string): Promise<boolean>;
  /** First block at or after a unix time (an estimate for a future time), and a block's time (M7 converter). */
  blockAtTime?(
    chain: ChainConfig,
    time: number,
  ): Promise<{ chain: string; block: number; time: number; estimate: boolean }>;
  blockTime?(chain: ChainConfig, block: number): Promise<{ chain: string; block: number; time: number } | null>;
  getActivity?(
    chain: ChainConfig,
    owner: string,
    before: number | null,
    /** May still be loading: only the no-history fallback waits for it. */
    heldTokens: string[] | Promise<string[]>,
  ): Promise<{ chain: ChainActivity; transfers: Transfer[] }>;
  /** Token security facts (M5). null when the address isn't a token on this chain. */
  /** `priority` "background": the alerts checker, which lets token pages use GoPlus first. */
  getTokenSecurity?(
    chain: ChainConfig,
    address: string,
    priority?: "page" | "portfolio" | "background",
  ): Promise<TokenSecurityFacts | null>;
  /** A contract's owner and upgrade history (F-063), read on-chain; chains with the tokenSecurity capability. */
  getControlHistory?(chain: ChainConfig, address: string): Promise<ControlHistory>;
  /** A token's mints, newest first (F-064); chains with the tokenSecurity capability. */
  getMints?(chain: ChainConfig, address: string): Promise<MintHistory>;
  /** The largest of a token's newest transfers (F-125), from 1 to 3 pages; chains with the tokenSecurity capability. */
  getLargeTransfers?(chain: ChainConfig, address: string, pages: number): Promise<LargeTransfers>;
  /** A token's Uniswap v4 pools (F-105, step 7); null on chains without Uniswap v4. */
  getV4Pools?(chain: ChainConfig, address: string): Promise<V4Pools | null>;
  /** A token's Curve pools (F-105, step 8); null on chains where Curve has no registry. */
  getCurvePools?(chain: ChainConfig, address: string): Promise<CurvePools | null>;
  /** A token's Balancer v2 pools (F-105, step 8b); null on chains without Balancer's Vault. */
  getBalancerPools?(chain: ChainConfig, address: string): Promise<BalancerPools | null>;
  /** Who created a contract (F-069); chains with the tokenSecurity capability. */
  getDeployer?(chain: ChainConfig, address: string): Promise<DeployerInfo>;
  /** The contract's code fingerprint for the scam-clone check (F-193); "no-code" for wallets, null if too small. */
  getCodeFingerprint?(chain: ChainConfig, address: string): Promise<CodeFingerprint | null | "no-code">;
  /** How many transactions an address has confirmed (its next nonce), for F-031's replaced-or-dropped check. */
  getNonce?(chain: ChainConfig, address: string): Promise<number>;
  /** Contracts a wallet sent to: published source and age (F-049 follow-up); known pools are left out. */
  getContactContracts?(chain: ChainConfig, addresses: string[]): Promise<ContactContractFacts[]>;
  /** Safe multisig facts (F-166) read on-chain; null when the address isn't a Safe. */
  getSafe?(chain: ChainConfig, address: string): Promise<SafeInfo | null>;
  /** Timelock settings and recently scheduled operations (F-174); null when the address isn't a timelock. */
  getTimelock?(chain: ChainConfig, address: string): Promise<TimelockInfo | null>;
  /** A wallet's coin and token balances at a past block (F-095); null when no node keeps old state. */
  getBalancesAtBlock?(
    chain: ChainConfig,
    wallet: string,
    tokens: string[],
    block: bigint,
  ): Promise<BalancesAtBlock | null>;
  /** Tokens a wallet sent or received since a block (F-095); null without a transfer index. */
  getTokensMovedSince?(
    chain: ChainConfig,
    wallet: string,
    fromBlock: bigint,
  ): Promise<{ tokens: MovedToken[]; complete: boolean } | null>;
  /**
   * A wallet's coin and token transfers between two blocks, oldest first (F-097), at most `maxPages` index pages each
   * way; null without a transfer index.
   */
  getWalletTransfers?(
    chain: ChainConfig,
    wallet: string,
    fromBlock: bigint,
    toBlock: bigint,
    maxPages: number,
  ): Promise<WalletTransfers | null>;
  /**
   * Wallet Statement: everything that changed a wallet's balance of one asset (`token` null: the network's coin)
   * between two blocks, with the balances read at both ends; null without a transfer index or old
   * state, `tooLarge` (transactions sent) when the wallet is over the limit.
   */
  getStatementData?(
    chain: ChainConfig,
    wallet: string,
    token: string | null,
    fromBlock: bigint,
    toBlock: bigint,
    limits: StatementLimits,
  ): Promise<StatementData | { tooLarge: number } | null>;
  /** The last block of a UTC day (yyyy-mm-dd); null while the day isn't over or before the chain started. */
  /** `near`: known blocks around that time (saved day blocks), which shorten the search. */
  getDayCloseBlock?(chain: ChainConfig, day: string, near?: bigint[]): Promise<bigint | null>;
  /**
   * USD prices at a past block for the native coin and the tokens, by CRYPY's own price method (Phase 3 foundation A);
   * null when no node that keeps old state is configured. Tokens without a reliable price are left out.
   */
  getPricesAtBlock?(
    chain: ChainConfig,
    tokens: { address: string; decimals: number | null }[],
    block: bigint,
  ): Promise<PricesAtBlock | null>;
  /** Token prices now and about 24 hours ago (F-221), keyed by lower-case address. */
  getTokenQuotes?(
    chain: ChainConfig,
    tokens: string[],
  ): Promise<Map<string, { usd: number | null; usd24h: number | null }>>;
}
