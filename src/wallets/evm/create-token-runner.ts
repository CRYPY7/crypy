/**
 * Runs Token Creator transactions in the user's wallet. Reviewed module: besides the revoke, payment, batch revoke and
 * sign-in runners, the only one allowed to ask the wallet for anything (eslint.config.mjs), and it may only send the
 * transactions create-token.ts built and checked. Every step:
 *   1. the connected account must be the creator (or the token's owner, for next steps);
 *   2. the wallet must be on the right network (the wallet asks to switch; nothing is signed);
 *   3. the calldata is built and checked by create-token.ts (CRYPY factory from config, exact value);
 *   4. the exact transaction is tested first with eth_call; if it would fail, the wallet isn't opened;
 *   5. the user confirms one transaction in their wallet;
 *   6. after the receipt (following a sped-up or replaced transaction), the TokenCreated event is read from the
 *      factory's own log in that receipt.
 */
import type { Config } from "wagmi";
import {
  call,
  estimateGas,
  getBalance,
  getConnection,
  getGasPrice,
  getTransactionCount,
  readContract,
  sendTransaction,
  switchChain,
  waitForTransactionReceipt,
} from "wagmi/actions";
import { type Hex, decodeErrorResult, getAddress } from "viem";
import { lockAbi, standardFactoryAbi, taxFactoryAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { decodeTokenCreated } from "@/lib/token-creator/onchain";
import type {
  CreateFailure,
  CreateOrder,
  CreateOutcome,
  CreatePreview,
  CreateStep,
  OwnerActionOutcome,
  TokenOwnerAction,
} from "../types";
import { buildCreate, buildOwnerAction } from "./create-token";
import { withAnswerTimeout } from "./wallet-add";
import { waitFailure, waitForWallet } from "./wallet-wait";

type ChainId = Config["chains"][number]["id"];

/** How long to wait for a receipt before handing over to the result page (which keeps checking). */
const RECEIPT_TIMEOUT_MS = 180_000;

function isRejection(error: unknown): boolean {
  let e = error as { name?: string; code?: number; cause?: unknown } | undefined;
  for (let i = 0; e && i < 6; i++) {
    if (e.name === "UserRejectedRequestError" || e.code === 4001) return true;
    e = e.cause as typeof e;
  }
  return false;
}

const errorAbi = [...standardFactoryAbi, ...taxFactoryAbi, ...taxTokenAbi, ...lockAbi].filter(
  (item) => item.type === "error",
);

/**
 * A node's "not enough coins" answer. Nodes word it differently: geth-style "insufficient funds for gas * price +
 * value", reth/revm-style "EVM error: OutOfFunds" (publicnode on BNB Chain), "out of funds".
 */
export const NO_FUNDS = /insufficient funds|out ?of ?funds/i;

/** The contract's error name, "insufficient-funds", or null when unknown. */
export function failureReason(error: unknown): string | null {
  let e = error as { data?: unknown; message?: unknown; cause?: unknown; details?: unknown } | undefined;
  for (let i = 0; e && i < 8; i++) {
    const text = `${String(e.message ?? "")} ${String(e.details ?? "")}`;
    if (NO_FUNDS.test(text)) return "insufficient-funds";
    const data = typeof e.data === "string" ? e.data : (e.data as { data?: unknown } | undefined)?.data;
    if (typeof data === "string" && /^0x[0-9a-fA-F]{8,}$/.test(data)) {
      try {
        return decodeErrorResult({ abi: errorAbi, data: data as Hex }).errorName;
      } catch {
        return null;
      }
    }
    e = e.cause as typeof e;
  }
  return null;
}

export function failure(error: unknown): { status: CreateFailure; reason?: string } {
  if (isRejection(error)) return { status: "rejected" };
  const reason = failureReason(error);
  if (reason === "insufficient-funds") return { status: "insufficient-funds" };
  return reason ? { status: "test-failed", reason } : { status: "test-failed" };
}

/** The token address createToken returns (one ABI-encoded address), or null for any other answer. */
export function createdAddress(data: Hex | undefined): `0x${string}` | null {
  if (!data || data.length !== 66 || !/^0x0{24}[0-9a-fA-F]{40}$/.test(data)) return null;
  const address = getAddress(`0x${data.slice(26)}`);
  return /^0x0{40}$/i.test(address) ? null : address;
}

export async function previewCreateToken(config: Config, order: CreateOrder): Promise<CreatePreview> {
  const empty: CreatePreview = { tested: false, token: null, fee: null, gasCost: null, reason: null };
  let tx;
  try {
    tx = buildCreate(order);
  } catch {
    return { ...empty, reason: "invalid-order" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.creator);
  let fee: string | null = null;
  try {
    const abi = order.args.kind === "standard" ? standardFactoryAbi : taxFactoryAbi;
    fee = String(await readContract(config, { chainId, address: tx.to, abi, functionName: "fee" }));
  } catch {
    return { ...empty, reason: "unreachable" };
  }
  // The fee changed since the page read it (the owner's timelock): the order must be made again.
  if (!order.pass && fee !== order.fee) return { ...empty, fee, reason: "fee-changed" };
  // The wallet's coins first: a test without enough of them only fails, and some nodes don't say why.
  const balance = await coinBalance(config, chainId, account);
  if (balance !== null && balance < tx.value)
    return { ...empty, fee, reason: "insufficient-funds", balance: String(balance), need: String(tx.value) };
  try {
    const result = await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
    const token = createdAddress(result.data);
    // The factory always returns the new token's address; anything else is not a CRYPY factory answering.
    if (!token) return { ...empty, fee, reason: "test-failed" };
    let gasCost: string | null = null;
    try {
      const [gas, price] = await Promise.all([
        estimateGas(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
        getGasPrice(config, { chainId }),
      ]);
      gasCost = String(gas * price);
    } catch {
      // Tested but no estimate: the page says the gas couldn't be estimated.
    }
    return { tested: true, token, fee, gasCost, reason: null };
  } catch (error) {
    return { ...empty, fee, reason: failureReason(error) ?? "test-failed" };
  }
}

/** The wallet's coin balance on a chain (our public nodes, never the wallet), or null when it can't be read. */
export async function coinBalance(config: Config, chainId: ChainId, account: `0x${string}`): Promise<bigint | null> {
  try {
    return (await getBalance(config, { chainId, address: account })).value;
  } catch {
    return null;
  }
}

export async function onRightNetwork(config: Config, chainId: number): Promise<boolean> {
  if (getConnection(config).chainId === chainId) return true;
  try {
    // A phone wallet may never answer a network switch: give up after a while instead of waiting forever.
    await withAnswerTimeout(switchChain(config, { chainId: chainId as ChainId }));
    return true;
  } catch {
    return false;
  }
}

/** The account's mined transaction count: once it moves on, a transaction the wallet sent has been mined. */
export async function minedNonce(config: Config, chainId: number, account: `0x${string}`): Promise<number> {
  return getTransactionCount(config, { chainId: chainId as ChainId, address: account, blockTag: "latest" });
}

/** Waits for the receipt, following a transaction the wallet sped up or replaced. */
export async function receiptOf(config: Config, chainId: number, hash: Hex) {
  let final = hash;
  let cancelled = false;
  const receipt = await waitForTransactionReceipt(config, {
    chainId: chainId as ChainId,
    hash,
    timeout: RECEIPT_TIMEOUT_MS,
    onReplaced: (replacement) => {
      final = replacement.transaction.hash;
      // "cancelled": the wallet sent a zero-value transaction to itself instead; "replaced": another transaction took
      // its place (same nonce). Either way the receipt is someone else's, so this action didn't happen. "repriced" is
      // the same transaction with a higher fee: its receipt counts.
      if (replacement.reason === "cancelled" || replacement.reason === "replaced") cancelled = true;
    },
  });
  return { receipt, hash: final, cancelled };
}

/** For waitForWallet: true when the hash's receipt is a success (and wasn't replaced by another transaction). */
export function receiptOk(config: Config, chainId: number) {
  return async (hash: Hex): Promise<boolean> => {
    const r = await receiptOf(config, chainId, hash);
    return !r.cancelled && r.receipt.status === "success";
  };
}

export async function runCreateToken(
  config: Config,
  order: CreateOrder,
  onStep: (step: CreateStep) => void,
): Promise<CreateOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildCreate(order);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== order.creator.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== order.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, order.chainId))) return { status: "wrong-network" };
  }
  const account = getAddress(order.creator);
  const chainId = order.chainId as ChainId;

  onStep("testing");
  try {
    const result = await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
    if (!createdAddress(result.data)) return { status: "test-failed" };
  } catch (error) {
    return failure(error);
  }

  // The wallet's answer may never arrive (phone wallets): the account's transaction count moving on also ends the
  // wait. Without a hash there is no result page to open; the token then shows in "My tokens".
  let before: number;
  try {
    before = await minedNonce(config, order.chainId, account);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => (await minedNonce(config, order.chainId, account)) > before,
    onHash: () => onStep("pending"),
  });
  // Sent but slow: the result page keeps checking this transaction.
  if (waited.status === "slow" && waited.hash) return { status: "sent", hash: waited.hash };
  const stop = waitFailure(waited, failure);
  if (stop) return stop;
  if (waited.status !== "done" || !waited.hash) return { status: "failed", reason: "unseen" };
  const hash = waited.hash;
  let result;
  try {
    result = await receiptOf(config, order.chainId, hash);
  } catch {
    // Not mined yet (or the node didn't answer): the result page keeps checking this transaction.
    return { status: "sent", hash };
  }
  if (result.cancelled || result.receipt.status !== "success") return { status: "reverted", hash: result.hash };
  const created = result.receipt.logs
    .filter((log) => log.address.toLowerCase() === tx.to.toLowerCase())
    .map((log) => decodeTokenCreated(log))
    .find((c) => c !== null && c.creator.toLowerCase() === account.toLowerCase());
  if (!created) return { status: "sent", hash: result.hash };
  return { status: "created", hash: result.hash, token: created.token, block: result.receipt.blockNumber.toString() };
}

export async function runTokenOwnerAction(
  config: Config,
  action: TokenOwnerAction,
  onStep: (step: CreateStep) => void,
): Promise<OwnerActionOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildOwnerAction(action);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== action.owner.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== action.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, action.chainId))) return { status: "wrong-network" };
  }
  const chainId = action.chainId as ChainId;
  const account = getAddress(action.owner);
  try {
    const owner = await readContract(config, { chainId, address: tx.to, abi: taxTokenAbi, functionName: "owner" });
    if (owner.toLowerCase() !== account.toLowerCase()) return { status: "not-owner" };
  } catch {
    return { status: "failed", reason: "unreachable" };
  }

  onStep("testing");
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    return failure(error);
  }

  return sendOwnerTransaction(config, action.chainId, account, tx, onStep);
}

/**
 * Sends one owner transaction (token owner or lock owner) and waits for it without trusting the wallet's answer to
 * arrive: the account's transaction count moving on also ends the wait. Never an endless spinner (reason "slow").
 */
export async function sendOwnerTransaction(
  config: Config,
  chainId: number,
  account: `0x${string}`,
  tx: { to: `0x${string}`; data: Hex },
  onStep: (step: CreateStep) => void,
): Promise<OwnerActionOutcome> {
  let before: number;
  try {
    before = await minedNonce(config, chainId, account);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId: chainId as ChainId, account, to: tx.to, data: tx.data, value: 0n }),
    receipt: receiptOk(config, chainId),
    settled: async () => (await minedNonce(config, chainId, account)) > before,
    onHash: () => onStep("pending"),
  });
  return waitFailure(waited, failure) ?? { status: "done", hash: waited.status === "done" ? waited.hash : null };
}
