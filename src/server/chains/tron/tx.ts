import "server-only";
import { z } from "zod";
import type { TronChainConfig } from "@/config/tron";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { tronFromHex, tronToEvmHex } from "@/lib/chains/tron-address";
import type { TxStatus } from "@/lib/chains/types";
import { type TokenDetails, tokenDetails } from "@/server/tokens/registry";
import { tronTokenReader } from "./account";
import { tronWallet } from "./providers";

/**
 * A Tron transaction for the transaction page (step 1 part C): what kind it is, whether it worked, who sent it to
 * whom, the TRX it moved, what it cost (TRX burned, energy, bandwidth), and the TRC-20 transfers and approvals in its
 * logs, with token names from the shared registry.
 *
 * Cost per uncached page: 2 HTTP reads (gettransactionbyid, gettransactioninfobyid) plus 3 contract reads for each
 * token the registry doesn't know yet (at most MAX_LOGS distinct tokens, in practice a handful). Free.
 */
const TX_ID = /^[0-9a-f]{64}$/;
/** Logs read from one transaction; more are cut and the page says so. */
export const MAX_LOGS = 200;

const TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const APPROVAL = "8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";

const int = z.number().int().nonnegative();
const hexAddress = z.string().regex(/^41[0-9a-fA-F]{40}$/);
const word = z.string().regex(/^[0-9a-fA-F]{64}$/);

const txAnswer = z.object({
  txID: z.string().regex(TX_ID),
  ret: z.array(z.object({ contractRet: z.string().max(64).optional() })).optional(),
  raw_data: z.object({
    timestamp: int.optional(),
    contract: z
      .array(
        z.object({
          type: z.string().max(64),
          parameter: z.object({
            value: z
              .object({
                owner_address: hexAddress.optional(),
                to_address: hexAddress.optional(),
                contract_address: hexAddress.optional(),
                receiver_address: hexAddress.optional(),
                amount: int.optional(),
                call_value: int.optional(),
                balance: int.optional(),
                frozen_balance: int.optional(),
                unfreeze_balance: int.optional(),
                asset_name: z.string().max(128).optional(),
                data: z.string().optional(),
              })
              .loose(),
          }),
        }),
      )
      .min(1),
  }),
});

const infoAnswer = z.object({
  blockNumber: int.optional(),
  blockTimeStamp: int.optional(),
  fee: int.optional(),
  result: z.string().max(32).optional(),
  receipt: z
    .object({
      energy_usage: int.optional(),
      origin_energy_usage: int.optional(),
      energy_usage_total: int.optional(),
      energy_fee: int.optional(),
      net_usage: int.optional(),
      net_fee: int.optional(),
      result: z.string().max(64).optional(),
    })
    .optional(),
  log: z
    .array(
      z
        .object({
          address: z.string().regex(/^(?:41)?[0-9a-fA-F]{40}$/),
          topics: z.array(word).max(4).optional(),
          data: z.string().optional(),
        })
        .loose(),
    )
    .optional(),
});

export interface TronTokenMove {
  /** The token contract (base58). */
  token: string;
  from: string;
  to: string;
  /** Raw amount (BigInt string); the token's decimals are in `tokens`. */
  raw: string;
}

export interface TronApprovalEvent {
  token: string;
  owner: string;
  spender: string;
  raw: string;
}

export interface TronTxDetails {
  hash: string;
  status: TxStatus;
  /** Why a contract call stopped (REVERT, OUT_OF_ENERGY…); null when it worked. */
  failure: string | null;
  /** Tron's own name of the transaction type, e.g. TransferContract or TriggerSmartContract. */
  type: string;
  from: string;
  /** Receiver, called contract, or the account resources were delegated to; null when there is none. */
  to: string | null;
  /** The transaction calls a contract (TriggerSmartContract). */
  call: boolean;
  /** The 4-byte function selector of a contract call (hex, no 0x); null otherwise. */
  method: string | null;
  /** TRX the transaction itself moves or stakes, in sun ("0" when none). */
  amountSun: string;
  /** A TRC-10 transfer: the token's id and raw amount. */
  trc10: { id: string; raw: string } | null;
  blockNumber: string | null;
  /** Block time (ms), or the time the sender signed it while pending. */
  time: number | null;
  fee: {
    /** All TRX burned for this transaction, in sun. */
    burnedSun: string;
    energyTotal: number;
    /** Energy from the sender's staked TRX. */
    energyStaked: number;
    /** Energy the contract's owner paid for. */
    energyByContract: number;
    /** TRX burned to buy energy, in sun. */
    energyBurnedSun: string;
    /** Bandwidth from the sender's free or staked allowance. */
    bandwidth: number;
    /** TRX burned for bandwidth, in sun. */
    bandwidthBurnedSun: string;
  };
  transfers: TronTokenMove[];
  approvals: TronApprovalEvent[];
  /** Token details keyed by the token's base58 address; null when the contract didn't answer like a token. */
  tokens: Record<string, TokenDetails | null>;
  /** More than MAX_LOGS logs: the lists are cut. */
  logsCut: boolean;
}

const isEmpty = (value: unknown) =>
  typeof value === "object" && value !== null && Object.keys(value as object).length === 0;

/** A 32-byte topic holding an address → base58 (the top 12 bytes must be zero). */
function topicAddress(topic: string): string | null {
  return /^0{24}/.test(topic) ? tronFromHex(`41${topic.slice(24)}`) : null;
}

/** TRC-10 ids are written as hex-encoded ASCII digits. */
function trc10Id(hex: string | undefined): string | null {
  if (!hex || !/^(?:[0-9a-fA-F]{2})+$/.test(hex)) return null;
  const text = Buffer.from(hex, "hex").toString("latin1");
  return /^\d{1,16}$/.test(text) ? text : null;
}

/** Turn the two raw answers into the page's view. Exported for tests; the answers are checked here. */
export function readTronTx(id: string, txRaw: unknown, infoRaw: unknown) {
  const tx = txAnswer.parse(txRaw);
  if (tx.txID !== id) return null;
  const info = isEmpty(infoRaw) ? null : infoAnswer.parse(infoRaw);
  const contract = tx.raw_data.contract[0]!;
  const value = contract.parameter.value;
  const inBlock = info?.blockNumber !== undefined;
  const ret = tx.ret?.[0]?.contractRet ?? info?.receipt?.result;
  const worked = ret === undefined || ret === "SUCCESS";
  const status: TxStatus = !inBlock ? "pending" : worked && info?.result !== "FAILED" ? "success" : "reverted";
  const to = value.to_address ?? value.contract_address ?? value.receiver_address;
  const call = contract.type === "TriggerSmartContract";
  const data = typeof value.data === "string" && /^[0-9a-fA-F]{8}/.test(value.data) ? value.data : null;
  const amount =
    value.amount ?? value.call_value ?? value.balance ?? value.frozen_balance ?? value.unfreeze_balance ?? 0;
  const id10 = contract.type === "TransferAssetContract" ? trc10Id(value.asset_name) : null;

  const logs = info?.log ?? [];
  const transfers: TronTokenMove[] = [];
  const approvals: TronApprovalEvent[] = [];
  for (const log of logs.slice(0, MAX_LOGS)) {
    const topics = log.topics ?? [];
    // TRC-20 events have 3 topics; 4 means an NFT (TRC-721), not shown in step 1.
    if (topics.length !== 3 || !/^(?:0x)?[0-9a-fA-F]{64}$/.test(log.data ?? "")) continue;
    const kind = topics[0]!.toLowerCase();
    if (kind !== TRANSFER && kind !== APPROVAL) continue;
    const a = topicAddress(topics[1]!);
    const b = topicAddress(topics[2]!);
    if (!a || !b) continue;
    const token = tronFromHex(log.address.length === 40 ? `41${log.address}` : log.address);
    const raw = BigInt(`0x${log.data!.replace(/^0x/, "")}`).toString();
    if (kind === TRANSFER) transfers.push({ token, from: a, to: b, raw });
    else approvals.push({ token, owner: a, spender: b, raw });
  }

  const receipt = info?.receipt ?? {};
  return {
    hash: id,
    status,
    failure: status === "reverted" ? sanitizeTokenText(ret ?? info?.result ?? "FAILED", 32) : null,
    type: sanitizeTokenText(contract.type, 64),
    from: value.owner_address ? tronFromHex(value.owner_address) : "",
    to: to ? tronFromHex(to) : null,
    call,
    method: call && data ? data.slice(0, 8).toLowerCase() : null,
    amountSun: String(amount),
    trc10: id10 ? { id: id10, raw: String(value.amount ?? 0) } : null,
    blockNumber: inBlock ? String(info!.blockNumber) : null,
    time: info?.blockTimeStamp ?? tx.raw_data.timestamp ?? null,
    fee: {
      burnedSun: String(info?.fee ?? 0),
      energyTotal: receipt.energy_usage_total ?? 0,
      energyStaked: receipt.energy_usage ?? 0,
      energyByContract: receipt.origin_energy_usage ?? 0,
      energyBurnedSun: String(receipt.energy_fee ?? 0),
      bandwidth: receipt.net_usage ?? 0,
      bandwidthBurnedSun: String(receipt.net_fee ?? 0),
    },
    transfers,
    approvals,
    logsCut: logs.length > MAX_LOGS,
  } satisfies Omit<TronTxDetails, "tokens">;
}

/** The transaction, or null when Tron doesn't know it. Throws when the providers can't be reached. */
export async function getTronTx(chain: TronChainConfig, hash: string): Promise<TronTxDetails | null> {
  const id = hash.replace(/^0x/i, "").toLowerCase();
  if (!TX_ID.test(id)) return null;
  const [txRaw, infoRaw] = await Promise.all([
    tronWallet(chain, "/wallet/gettransactionbyid", { value: id }),
    tronWallet(chain, "/wallet/gettransactioninfobyid", { value: id }),
  ]);
  if (isEmpty(txRaw)) return null;
  const tx = readTronTx(id, txRaw, infoRaw);
  if (!tx) return null;

  const tokenList = [...new Set([...tx.transfers, ...tx.approvals].map((e) => e.token))];
  const hexOf = new Map(tokenList.map((token) => [token, tronToEvmHex(token).toLowerCase()]));
  const details =
    tokenList.length === 0
      ? new Map<string, TokenDetails | null>()
      : await tokenDetails("tron", [...hexOf.values()], tronTokenReader(chain)).catch(
          () => new Map<string, TokenDetails | null>(),
        );
  const tokens = Object.fromEntries(tokenList.map((token) => [token, details.get(hexOf.get(token)!) ?? null]));
  return { ...tx, tokens };
}
