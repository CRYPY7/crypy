import "server-only";
import { configuredLocks } from "@/config/token-creator";
import { decodeLockLog } from "@/lib/token-lock/events";
import { tcChain, tcClient, tcLogsClient } from "@/server/token-creator/networks";
import { readLockCursor, saveLockCursor, saveLockEvent } from "./store";

/**
 * Reads new events of CRYPY's lock contract on one chain (worker, every minute, owner process only) with eth_getLogs
 * over the lock's own address since the last block read, and saves them as lock history. The lock's state itself is
 * never taken from here: pages read it from the contract.
 */

const MAX_STEP = 5_000n;
const MIN_STEP = 50n;
const MAX_REQUESTS = 20;
const FIRST_LOOKBACK = 5_000n;

const steps = new Map<string, bigint>();

export async function indexLocks(chainKey: string): Promise<number> {
  const chain = tcChain(chainKey);
  const lock = configuredLocks().find((l) => l.chain === chainKey);
  if (!chain || !lock) return 0;
  const head = await tcClient(chain).getBlockNumber();
  const to = head - BigInt(chain.confirmations);
  // One cursor per lock contract: a new lock contract on a network is read from its own deployment block.
  const cursorKey = `${chain.key}@${lock.address.toLowerCase()}`;
  const cursor = await readLockCursor(cursorKey);
  const deployed = BigInt(lock.fromBlock);
  let from = cursor !== null ? cursor + 1n : deployed > 0n ? deployed : to - FIRST_LOOKBACK;
  if (from > to) return 0;

  const client = tcLogsClient(chain);
  let found = 0;
  let step = steps.get(chain.key) ?? MAX_STEP;
  for (let requests = 0; from <= to && requests < MAX_REQUESTS; requests++) {
    const end = from + step - 1n > to ? to : from + step - 1n;
    let logs;
    try {
      logs = await client.getLogs({ address: lock.address, fromBlock: from, toBlock: end });
    } catch {
      if (step <= MIN_STEP) break;
      step = step / 2n < MIN_STEP ? MIN_STEP : step / 2n;
      continue;
    }
    const times = new Map<bigint, Date>();
    for (const log of logs) {
      if (log.address.toLowerCase() !== lock.address.toLowerCase()) continue;
      if (log.blockNumber === null || !log.transactionHash || log.logIndex === null) continue;
      const event = decodeLockLog(log);
      if (!event) continue;
      if (!times.has(log.blockNumber)) {
        const block = await tcClient(chain)
          .getBlock({ blockNumber: log.blockNumber })
          .catch(() => null);
        times.set(log.blockNumber, block ? new Date(Number(block.timestamp) * 1000) : new Date());
      }
      await saveLockEvent({
        ...event,
        chain: chain.key,
        lock: lock.address,
        txHash: log.transactionHash,
        logIndex: log.logIndex,
        block: log.blockNumber,
        at: times.get(log.blockNumber)!,
      });
      found++;
    }
    await saveLockCursor(cursorKey, end);
    from = end + 1n;
    if (step < MAX_STEP) step = step * 2n > MAX_STEP ? MAX_STEP : step * 2n;
  }
  steps.set(chain.key, step);
  return found;
}
