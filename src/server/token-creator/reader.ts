import "server-only";
import { getAddress } from "viem";
import { configuredFactories } from "@/config/token-creator";
import { decodeTokenCreated, tokenCreatedTopic } from "@/lib/token-creator/onchain";
import { serverEnv } from "@/server/env";
import { type TcChain, tcChain, tcClient, tcLogsClient } from "./networks";
import { type CreatedToken, readCursor, saveCreated, saveCursor } from "./store";

/**
 * Reads TokenCreated events from CRYPY's own factories (config/token-creator.ts), never from a browser's word:
 *  - one transaction (the result page): its receipt, then the factory's log in it;
 *  - all new events (the worker, every minute): eth_getLogs over the factories' addresses since the last block read.
 * Found creations are saved (store.ts), which also queues their source verification.
 */

const factoriesOn = (chain: string) =>
  configuredFactories()
    .filter((f) => f.chain === chain)
    .map((f) => f.address.toLowerCase());

function explorerSetting(): "off" | "pending" {
  return serverEnv.TOKEN_CREATOR_EXPLORER_VERIFY === "on" && serverEnv.ETHERSCAN_API_KEY ? "pending" : "off";
}

async function saveLog(
  chain: TcChain,
  log: {
    address: string;
    topics: readonly string[];
    data: string;
    transactionHash: string | null;
    blockNumber: bigint | null;
  },
  blockTime: Date,
): Promise<CreatedToken | null> {
  if (!factoriesOn(chain.key).includes(log.address.toLowerCase())) return null;
  const created = decodeTokenCreated(log);
  if (!created || created.chainId !== BigInt(chain.evmChainId) || !log.transactionHash || log.blockNumber === null)
    return null;
  return saveCreated({
    chain: chain.key,
    token: created.token,
    creator: created.creator,
    kind: created.kind,
    factory: getAddress(log.address),
    txHash: log.transactionHash,
    block: log.blockNumber,
    feePaid: String(created.feePaid),
    passUsed: created.passUsed,
    createdAt: blockTime,
    explorer: explorerSetting(),
  });
}

export type CreationLookup =
  | { status: "created"; token: CreatedToken }
  | { status: "pending" }
  | { status: "failed" }
  | { status: "not-creation" }
  | { status: "not-found" };

/** The creation in one transaction, read from its receipt. */
export async function creationFromTx(chainKey: string, hash: string): Promise<CreationLookup> {
  const chain = tcChain(chainKey);
  if (!chain || factoriesOn(chainKey).length === 0) return { status: "not-found" };
  const client = tcClient(chain);
  const receipt = await client.getTransactionReceipt({ hash: hash as `0x${string}` }).catch((error: unknown) => {
    if ((error as { name?: string })?.name === "TransactionReceiptNotFoundError") return null;
    throw error;
  });
  if (!receipt) {
    const tx = await client.getTransaction({ hash: hash as `0x${string}` }).catch(() => null);
    return tx ? { status: "pending" } : { status: "not-found" };
  }
  if (receipt.status !== "success") {
    return receipt.to && factoriesOn(chainKey).includes(receipt.to.toLowerCase())
      ? { status: "failed" }
      : { status: "not-creation" };
  }
  const block = await client.getBlock({ blockNumber: receipt.blockNumber }).catch(() => null);
  const time = block ? new Date(Number(block.timestamp) * 1000) : new Date();
  for (const log of receipt.logs) {
    const saved = await saveLog(chain, log, time);
    if (saved) return { status: "created", token: saved };
  }
  return { status: "not-creation" };
}

const MAX_STEP = 5_000n;
const MIN_STEP = 50n;
/** Requests per chain per round, so a long gap is caught up over several rounds. */
const MAX_REQUESTS = 20;
/** First round without a deployment block: look back this far. */
const FIRST_LOOKBACK = 5_000n;

const steps = new Map<string, bigint>();

/** Reads new TokenCreated events on one chain and saves them. Returns how many were found. */
export async function indexChain(chainKey: string): Promise<number> {
  const chain = tcChain(chainKey);
  const factories = configuredFactories().filter((f) => f.chain === chainKey);
  if (!chain || factories.length === 0) return 0;
  const head = await tcClient(chain).getBlockNumber();
  const to = head - BigInt(chain.confirmations);
  // The cursor belongs to this exact set of factories: when one is added to a network already read, the new key starts
  // over from the earliest deployment block, so the new factory's earlier creations aren't skipped (saves are
  // idempotent, so blocks read again cost requests only).
  const cursorKey = `${chain.key}@${factories
    .map((f) => f.address.toLowerCase())
    .sort()
    .join(",")}`;
  const cursor = await readCursor(cursorKey);
  const deployed = BigInt(Math.min(...factories.map((f) => f.fromBlock)));
  let from = cursor !== null ? cursor + 1n : deployed > 0n ? deployed : to - FIRST_LOOKBACK;
  if (from > to) return 0;

  const client = tcLogsClient(chain);
  const addresses = factories.map((f) => f.address);
  let found = 0;
  let step = steps.get(chain.key) ?? MAX_STEP;
  for (let requests = 0; from <= to && requests < MAX_REQUESTS; requests++) {
    const end = from + step - 1n > to ? to : from + step - 1n;
    let logs;
    try {
      logs = await client.getLogs({ address: addresses, fromBlock: from, toBlock: end });
    } catch {
      if (step <= MIN_STEP) break;
      step = step / 2n < MIN_STEP ? MIN_STEP : step / 2n;
      continue;
    }
    const creations = logs.filter((l) => l.topics[0]?.toLowerCase() === tokenCreatedTopic);
    const times = new Map<bigint, Date>();
    for (const log of creations) {
      if (log.blockNumber === null) continue;
      if (!times.has(log.blockNumber)) {
        const block = await tcClient(chain)
          .getBlock({ blockNumber: log.blockNumber })
          .catch(() => null);
        times.set(log.blockNumber, block ? new Date(Number(block.timestamp) * 1000) : new Date());
      }
      if (await saveLog(chain, log, times.get(log.blockNumber)!)) found++;
    }
    await saveCursor(cursorKey, end);
    from = end + 1n;
    if (step < MAX_STEP) step = step * 2n > MAX_STEP ? MAX_STEP : step * 2n;
  }
  steps.set(chain.key, step);
  return found;
}
