/**
 * Runs a revoke in the user's wallet. The ONLY module allowed to ask the wallet to send a transaction
 * (eslint.config.mjs; ARCHITECTURE.md §10, M6 review). Every step:
 *   1. the connected account must be the wallet that gave the approval;
 *   2. the wallet must be on the approval's chain (the wallet asks to switch; nothing is signed);
 *   3. the calldata is built and checked by revoke.ts (zeroing calls only, value 0);
 *   4. the exact transaction is tested first with eth_call; if it would fail, the wallet isn't opened;
 *   5. the user confirms in their wallet;
 *   6. after the receipt, the allowance is read again from the chain.
 */
import type { Config } from "wagmi";
import {
  call,
  estimateGas,
  getBlockNumber,
  getConnection,
  getGasPrice,
  readContract,
  sendTransaction,
  switchChain,
  waitForTransactionReceipt,
} from "wagmi/actions";
import { formatEther, getAddress, parseAbi } from "viem";
import type { RevokeOutcome, RevokePreview, RevokeRequest, RevokeStep } from "../types";
import { assertRevoke, buildRevoke, describeRevoke } from "./revoke";
import { withAnswerTimeout } from "./wallet-add";
import { waitForWallet } from "./wallet-wait";

const readAbi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function getApproved(uint256 tokenId) view returns (address)",
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
]);

type ChainId = Config["chains"][number]["id"];

function isRejection(error: unknown): boolean {
  const e = error as { code?: number; name?: string; cause?: { code?: number } } | null;
  return (
    e?.code === 4001 ||
    e?.cause?.code === 4001 ||
    e?.name === "UserRejectedRequestError" ||
    /reject|denied|cancel/i.test(String((error as Error)?.message ?? ""))
  );
}

export async function previewRevoke(config: Config, r: RevokeRequest): Promise<RevokePreview> {
  const tx = buildRevoke(r);
  const chainId = r.chainId as ChainId;
  let tested = false;
  let fee: string | null = null;
  try {
    await call(config, { chainId, account: getAddress(r.owner), to: tx.to, data: tx.data, value: 0n });
    tested = true;
    const [gas, price] = await Promise.all([
      estimateGas(config, { chainId, account: getAddress(r.owner), to: tx.to, data: tx.data, value: 0n }),
      getGasPrice(config, { chainId }),
    ]);
    fee = formatEther(gas * price);
  } catch {
    // Not tested: the dialog says so, and revoke() will refuse to open the wallet.
  }
  return { to: tx.to, call: describeRevoke(r), fee, tested };
}

export async function runRevoke(
  config: Config,
  r: RevokeRequest,
  onStep: (step: RevokeStep) => void,
): Promise<RevokeOutcome> {
  onStep("checking");
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account", connected: null };
  if (connection.address.toLowerCase() !== r.owner.toLowerCase())
    return { status: "wrong-account", connected: connection.address };
  const chainId = r.chainId as ChainId;
  if (connection.chainId !== r.chainId) {
    onStep("switching");
    try {
      await withAnswerTimeout(switchChain(config, { chainId }));
    } catch {
      return { status: "wrong-network" };
    }
  }

  const tx = buildRevoke(r);
  assertRevoke(tx, r);
  const account = getAddress(r.owner);

  onStep("testing");
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch {
    return { status: "test-failed" };
  }

  // The wallet's answer may never arrive (phone wallets): the permission read as zero on the chain also ends the wait.
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: 0n }),
    receipt: async (h) => (await waitForTransactionReceipt(config, { chainId, hash: h })).status === "success",
    settled: async () => allowanceCleared(config, r, await getBlockNumber(config, { chainId })),
    onHash: () => onStep("pending"),
  });
  if (waited.status === "rejected") return isRejection(waited.error) ? { status: "rejected" } : { status: "failed" };
  if (waited.status === "reverted") return { status: "failed", hash: waited.hash };
  if (waited.status === "slow")
    return { status: "failed", reason: "slow", ...(waited.hash ? { hash: waited.hash } : {}) };
  const hash = waited.hash;
  if (!hash) {
    // Cleared on the chain, but the wallet's answer never came: no receipt to show.
    const block = await getBlockNumber(config, { chainId }).catch(() => null);
    return { status: "revoked", hash: null, block: String(block ?? 0n), feePaid: null, cleared: true };
  }
  let receipt;
  try {
    receipt = await waitForTransactionReceipt(config, { chainId, hash });
  } catch {
    return { status: "failed", hash };
  }
  if (receipt.status !== "success") return { status: "failed", hash };

  onStep("verifying");
  const feePaid =
    receipt.gasUsed !== undefined && receipt.effectiveGasPrice !== undefined
      ? formatEther(receipt.gasUsed * receipt.effectiveGasPrice)
      : null;
  const cleared = await allowanceCleared(config, r, receipt.blockNumber);
  return { status: "revoked", hash, block: receipt.blockNumber.toString(), feePaid, cleared };
}

/** Reads the permission again at `blockNumber`: true only when the chain says it is zero (shared with batch revoke). */
export async function allowanceCleared(config: Config, r: RevokeRequest, blockNumber: bigint): Promise<boolean> {
  const account = getAddress(r.owner);
  const at = { chainId: r.chainId as ChainId, blockNumber } as const;
  try {
    if (r.kind === "token")
      return (
        (await readContract(config, {
          ...at,
          address: getAddress(r.token),
          abi: readAbi,
          functionName: "allowance",
          args: [account, getAddress(r.spender)],
        })) === 0n
      );
    if (r.kind === "nft-one") {
      const approved = await readContract(config, {
        ...at,
        address: getAddress(r.token),
        abi: readAbi,
        functionName: "getApproved",
        args: [BigInt(r.tokenId!)],
      });
      return approved.toLowerCase() !== r.spender.toLowerCase();
    }
    if (r.kind === "nft-all")
      return !(await readContract(config, {
        ...at,
        address: getAddress(r.token),
        abi: readAbi,
        functionName: "isApprovedForAll",
        args: [account, getAddress(r.spender)],
      }));
    const [amount] = await readContract(config, {
      ...at,
      address: getAddress(r.permit2!),
      abi: readAbi,
      functionName: "allowance",
      args: [account, getAddress(r.token), getAddress(r.spender)],
    });
    return amount === 0n;
  } catch {
    return false;
  }
}
