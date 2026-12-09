import { SNAPSHOT_MAX_TRANSFERS } from "./fallback";

/**
 * Holder Snapshot (task 8b): how many transfers a token has up to a block, estimated in two small reads before any
 * long job starts, and the mode that follows. Pure; unit-tested.
 *
 * The reads: the token's first transfer (its block), and the newest page of up to `sampleSize` transfers before the
 * block. If that page is the whole history, the count is exact. Otherwise the recent rate (transfers per block) is
 * stretched over the token's life: busy tokens were usually less busy early, so this tends to overestimate, which
 * errs on the side of not starting a job that can't finish.
 */
export interface TransferSample {
  /** Block of the token's first transfer, or null when it has none. */
  firstBlock: bigint | null;
  /** Transfers in the newest page. */
  count: number;
  /** Oldest block in that page. */
  oldestBlock: bigint | null;
  /** The page wasn't the whole history. */
  more: boolean;
}

export interface TransferEstimate {
  transfers: number;
  exact: boolean;
}

export function estimateTransfers(sample: TransferSample, block: bigint): TransferEstimate {
  if (sample.count === 0 || sample.firstBlock === null) return { transfers: 0, exact: true };
  if (!sample.more || sample.oldestBlock === null) return { transfers: sample.count, exact: true };
  const span = block - sample.oldestBlock + 1n;
  const life = block - sample.firstBlock + 1n;
  if (span <= 0n || life <= 0n) return { transfers: sample.count, exact: false };
  const estimate = Number((BigInt(sample.count) * life) / span);
  return { transfers: Math.max(sample.count + 1, Math.round(estimate)), exact: false };
}

/** "full": replay every transfer. "big": too many; use GoPlus's list (now) or today's largest holders at the block. */
export type SnapshotMode = "full" | "big";

/** Above this share of the limit, an estimate counts as too big (estimates can be off by a lot). */
export const BIG_FACTOR = 1.5;

export function chooseMode(input: {
  estimate: TransferEstimate | null;
  holderCount: number | null;
  knownTooBig: boolean;
}): SnapshotMode {
  if (input.knownTooBig) return "big";
  // Every holder received at least one transfer.
  if (input.holderCount !== null && input.holderCount > SNAPSHOT_MAX_TRANSFERS) return "big";
  const e = input.estimate;
  if (!e) return "full";
  if (e.exact) return e.transfers > SNAPSHOT_MAX_TRANSFERS ? "big" : "full";
  return e.transfers > SNAPSHOT_MAX_TRANSFERS * BIG_FACTOR ? "big" : "full";
}

/** Progress of a running snapshot: share done (never 100% before it finishes) and seconds left, when known. */
export function snapshotProgress(input: {
  transfers: number;
  estimate: number | null;
  startedAt: number | null;
  now: number;
  /** Transfers carried over from an earlier attempt (not read in this run, so not part of the speed). */
  carried?: number;
}): { share: number | null; etaSec: number | null } {
  if (!input.estimate || input.estimate <= 0) return { share: null, etaSec: null };
  const share = Math.min(0.99, input.transfers / input.estimate);
  const read = input.transfers - (input.carried ?? 0);
  if (input.startedAt === null || read <= 0) return { share, etaSec: null };
  const elapsed = (input.now - input.startedAt) / 1000;
  const rate = read / Math.max(1, elapsed);
  const left = Math.max(0, input.estimate - input.transfers);
  return { share, etaSec: Math.round(left / rate) };
}
