/**
 * Contract Reader, Write tab (step 3): sends a contract call from the person's own wallet. The ONLY transaction it
 * may send is the one CRYPY tested and the person reviewed, rebuilt and compared here first (contract-write.ts):
 *   1. the connected account must be the address the test ran from;
 *   2. the wallet must be on the contract's chain (the wallet asks to switch; nothing is signed);
 *   3. the calldata is built again from the ABI entry and arguments and must equal the tested calldata, the value
 *      must be zero unless the function is payable;
 *   4. the exact transaction is tested again with eth_call; if it would fail, the wallet isn't opened;
 *   5. the person confirms in their wallet; the page waits for the receipt (or the wallet's nonce to move, for phone
 *      wallets whose answer never arrives), at most 90 s before "Check again".
 * No signature other than the transaction itself is ever asked for.
 */
import type { Config } from "wagmi";
import {
  call,
  getBalance,
  getConnection,
  getGasPrice,
  getTransactionCount,
  readContract,
  sendTransaction,
  switchChain,
  waitForTransactionReceipt,
} from "wagmi/actions";
import { type Hex, formatEther, getAddress, parseAbi } from "viem";
import type { ContractWriteOutcome, ContractWriteRequest, ContractWriteStep, WriteBalances } from "../types";
import { assertContractWrite } from "./contract-write";
import { withAnswerTimeout } from "./wallet-add";
import { waitForWallet } from "./wallet-wait";

type ChainId = Config["chains"][number]["id"];
const balanceAbi = parseAbi(["function balanceOf(address owner) view returns (uint256)"]);

function isRejection(error: unknown): boolean {
  const e = error as { code?: number; name?: string; cause?: { code?: number } } | null;
  return (
    e?.code === 4001 ||
    e?.cause?.code === 4001 ||
    e?.name === "UserRejectedRequestError" ||
    /reject|denied|cancel/i.test(String((error as Error)?.message ?? ""))
  );
}

export async function writeBalances(
  config: Config,
  chainId: number,
  owner: string,
  token: string | null,
): Promise<WriteBalances> {
  const id = chainId as ChainId;
  const account = getAddress(owner);
  const [native, held, gasPrice] = await Promise.all([
    getBalance(config, { chainId: id, address: account })
      .then((b) => b.value.toString())
      .catch(() => null),
    token
      ? readContract(config, {
          chainId: id,
          address: getAddress(token),
          abi: balanceAbi,
          functionName: "balanceOf",
          args: [account],
        })
          .then((b) => b.toString())
          .catch(() => null)
      : Promise.resolve(null),
    getGasPrice(config, { chainId: id })
      .then((p) => p.toString())
      .catch(() => null),
  ]);
  return { native, token: held, gasPrice };
}

export async function switchNetwork(config: Config, chainId: number): Promise<boolean> {
  try {
    await withAnswerTimeout(switchChain(config, { chainId: chainId as ChainId }));
    return true;
  } catch {
    return false;
  }
}

export async function runContractWrite(
  config: Config,
  r: ContractWriteRequest,
  onStep: (step: ContractWriteStep) => void,
): Promise<ContractWriteOutcome> {
  onStep("checking");
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== r.from.toLowerCase()) return { status: "wrong-account" };
  const chainId = r.chainId as ChainId;
  if (connection.chainId !== r.chainId) {
    onStep("switching");
    if (!(await switchNetwork(config, r.chainId))) return { status: "wrong-network" };
  }

  let tx: { to: Hex; data: Hex; value: bigint };
  try {
    tx = assertContractWrite(r);
  } catch {
    return { status: "changed" };
  }
  const account = getAddress(r.from);

  onStep("testing");
  try {
    await call(config, { chainId, account, ...tx });
  } catch {
    return { status: "test-failed" };
  }

  const nonceBefore = await getTransactionCount(config, { chainId, address: account }).catch(() => null);
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, ...tx }),
    receipt: async (h) => (await waitForTransactionReceipt(config, { chainId, hash: h })).status === "success",
    // A phone wallet's answer may never arrive: the wallet's next transaction being mined also ends the wait.
    settled: async () =>
      nonceBefore !== null && (await getTransactionCount(config, { chainId, address: account })) > nonceBefore,
    onHash: () => onStep("pending"),
  });
  if (waited.status === "rejected") return isRejection(waited.error) ? { status: "rejected" } : { status: "failed" };
  if (waited.status === "reverted") return { status: "reverted", hash: waited.hash };
  if (waited.status === "slow")
    return { status: "failed", reason: "slow", ...(waited.hash ? { hash: waited.hash } : {}) };
  if (!waited.hash) return { status: "sent", hash: null, block: null, feePaid: null, logs: [] };
  try {
    const receipt = await waitForTransactionReceipt(config, { chainId, hash: waited.hash });
    if (receipt.status !== "success") return { status: "reverted", hash: waited.hash };
    return {
      status: "sent",
      hash: waited.hash,
      block: receipt.blockNumber.toString(),
      feePaid:
        receipt.gasUsed !== undefined && receipt.effectiveGasPrice !== undefined
          ? formatEther(receipt.gasUsed * receipt.effectiveGasPrice)
          : null,
      logs: receipt.logs
        .filter((l) => l.address.toLowerCase() === tx.to.toLowerCase())
        .slice(0, 50)
        .map((l) => ({ address: l.address, topics: [...l.topics], data: l.data, logIndex: l.logIndex ?? 0 })),
    };
  } catch {
    return { status: "sent", hash: waited.hash, block: null, feePaid: null, logs: [] };
  }
}
