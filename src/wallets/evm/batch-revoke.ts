/**
 * Batch revoke (X-27, paid features Part 2): several revokes in ONE wallet confirmation (EIP-5792 wallet_sendCalls,
 * atomic), plus CRYPY's fee as the last call unless the person has Pro.
 *
 * Only two kinds of call can ever be in a batch:
 *   - the zeroing revokes of revoke.ts (approve(spender, 0), setApprovalForAll(operator, false), approve(0x0, item)
 *     for one NFT, Permit2 approve 0),
 *     each checked by `assertRevoke`;
 *   - at most one fee call: the network's own coin sent to CRYPY's treasury (payment.ts `buildPayment`: the treasury
 *     constant, the quoted amount, no call data).
 * `assertBatch` checks the final list again, so a bug elsewhere can't add or change a call. Unit-tested.
 */
import { type Hex, getAddress } from "viem";
import { TREASURY_ADDRESS } from "@/config/payments";
import type { RevokeRequest } from "../types";
import { type PayQuote, buildPayment } from "./payment";
import { assertRevoke, buildRevoke } from "./revoke";

/** Most revokes in one batch (wallets limit how many calls one confirmation may hold). */
export const MAX_BATCH_REVOKES = 20;

export interface BatchCall {
  to: `0x${string}`;
  data?: Hex;
  value: bigint;
}

export interface BatchRevoke {
  chainId: number;
  owner: `0x${string}`;
  calls: BatchCall[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const key = (r: RevokeRequest) =>
  [r.kind, r.token, r.spender, r.permit2 ?? "", r.tokenId ?? ""].join("|").toLowerCase();

export function buildBatchRevoke(requests: RevokeRequest[], fee: PayQuote | null): BatchRevoke {
  if (requests.length < 2 || requests.length > MAX_BATCH_REVOKES) throw new Error("Batch: 2 to 20 revokes");
  const first = requests[0]!;
  if (!requests.every((r) => r.chainId === first.chainId && same(r.owner, first.owner)))
    throw new Error("Batch: one chain and one wallet");
  if (new Set(requests.map(key)).size !== requests.length) throw new Error("Batch: repeated revoke");
  const calls: BatchCall[] = requests.map((r) => {
    const tx = buildRevoke(r);
    return { to: tx.to, data: tx.data, value: 0n };
  });
  if (fee) calls.push(feeCall(fee, first));
  const batch = { chainId: first.chainId, owner: getAddress(first.owner), calls };
  assertBatch(batch, requests, fee);
  return batch;
}

function feeCall(fee: PayQuote, first: RevokeRequest): BatchCall {
  if (fee.coin !== "native") throw new Error("Batch: the fee is paid in the network's coin");
  if (!same(fee.payer, first.owner)) throw new Error("Batch: the fee is paid by the revoking wallet");
  const tx = buildPayment(fee);
  if (tx.chainId !== first.chainId) throw new Error("Batch: fee on another chain");
  if (tx.data !== undefined || tx.value <= 0n) throw new Error("Batch: fee must be a plain coin transfer");
  return { to: tx.to, value: tx.value };
}

/** Throws unless `batch` is exactly the revokes of `requests` (in order) and, when given, the fee to the treasury. */
export function assertBatch(batch: BatchRevoke, requests: RevokeRequest[], fee: PayQuote | null): void {
  const expected = requests.length + (fee ? 1 : 0);
  if (batch.calls.length !== expected) throw new Error("Batch: unexpected calls");
  requests.forEach((r, i) => {
    const call = batch.calls[i]!;
    if (!call.data) throw new Error("Batch: revoke without call data");
    assertRevoke({ to: call.to, data: call.data, value: call.value }, r);
  });
  if (fee) {
    const last = batch.calls[requests.length]!;
    if (!same(last.to, TREASURY_ADDRESS) || last.data !== undefined) throw new Error("Batch: fee goes to the treasury");
    if (last.value !== BigInt(fee.amountRaw)) throw new Error("Batch: fee amount");
  }
}
