/**
 * Runs a batch revoke in the user's wallet (X-27). Reviewed like revoke-runner.ts: the ONLY module allowed to ask the
 * wallet for a batch of calls (eslint.config.mjs allows it `sendCalls` and nothing else). Every step:
 *   1. the connected account must be the wallet that gave the approvals;
 *   2. the wallet must be on their chain (the wallet asks to switch; nothing is signed);
 *   3. the wallet must support atomic batches (EIP-5792): all calls succeed together or none does;
 *   4. the calls are built and checked by batch-revoke.ts (zeroing revokes, plus at most the fee to the treasury);
 *   5. each revoke is tested first with eth_call; if one would fail, the wallet isn't opened;
 *   6. the user confirms once in their wallet;
 *   7. after the receipt, every permission is read again from the chain.
 */
import type { Config } from "wagmi";
import { call, getCapabilities, getConnection, sendCalls, switchChain, waitForCallsStatus } from "wagmi/actions";
import { getAddress } from "viem";
import type { BatchRevokeOutcome, RevokeRequest, RevokeStep } from "../types";
import type { PayQuote } from "./payment";
import { buildBatchRevoke } from "./batch-revoke";
import { allowanceCleared } from "./revoke-runner";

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

/** Whether the connected wallet can run several calls in one atomic confirmation on `chainId`. Never signs. */
export async function batchSupport(config: Config, chainId: number): Promise<"atomic" | "none"> {
  try {
    const connection = getConnection(config);
    if (connection.status !== "connected" || !connection.address) return "none";
    const capabilities = (await getCapabilities(config, {
      account: connection.address,
      chainId: chainId as ChainId,
    })) as { atomic?: { status?: string } } | undefined;
    const status = capabilities?.atomic?.status;
    return status === "supported" || status === "ready" ? "atomic" : "none";
  } catch {
    return "none";
  }
}

export async function runBatchRevoke(
  config: Config,
  requests: RevokeRequest[],
  fee: PayQuote | null,
  onStep: (step: RevokeStep) => void,
): Promise<BatchRevokeOutcome> {
  onStep("checking");
  let batch;
  try {
    batch = buildBatchRevoke(requests, fee);
  } catch {
    return { status: "failed" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account", connected: null };
  if (connection.address.toLowerCase() !== batch.owner.toLowerCase())
    return { status: "wrong-account", connected: connection.address };
  const chainId = batch.chainId as ChainId;
  if (connection.chainId !== batch.chainId) {
    onStep("switching");
    try {
      await switchChain(config, { chainId });
    } catch {
      return { status: "wrong-network" };
    }
  }
  if ((await batchSupport(config, batch.chainId)) !== "atomic") return { status: "unsupported" };

  onStep("testing");
  const account = getAddress(batch.owner);
  for (let i = 0; i < requests.length; i++) {
    const c = batch.calls[i]!;
    try {
      await call(config, { chainId, account, to: c.to, data: c.data, value: 0n });
    } catch {
      return { status: "test-failed", index: i };
    }
  }

  onStep("confirm");
  let id: string;
  try {
    const sent = await sendCalls(config, {
      chainId,
      account,
      calls: batch.calls.map((c) => ({ to: c.to, data: c.data, value: c.value })),
      forceAtomic: true,
    });
    id = sent.id;
  } catch (error) {
    return isRejection(error) ? { status: "rejected" } : { status: "failed" };
  }

  onStep("pending");
  let result;
  try {
    result = await waitForCallsStatus(config, { id, timeout: 300_000 });
  } catch {
    return { status: "failed" };
  }
  const receipt = result.receipts?.at(-1);
  if (result.status !== "success" || !receipt) return { status: "failed", hash: receipt?.transactionHash };

  onStep("verifying");
  const cleared = await Promise.all(requests.map((r) => allowanceCleared(config, r, receipt.blockNumber)));
  return { status: "revoked", hash: receipt.transactionHash, block: receipt.blockNumber.toString(), cleared };
}
