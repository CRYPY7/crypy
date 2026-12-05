/**
 * Token and LP Lock events, decoded from a log of CRYPY's lock contract (pure; unit-tested in token-lock.test.ts).
 * Only LockCreated, LockExtended, LockTransferred and Withdrawn are history; the contract's admin events are ignored.
 */
import { decodeEventLog } from "viem";
import { lockAbi } from "@/lib/token-creator/abi.generated";

export type LockEventKind = "created" | "extended" | "transferred" | "withdrawn";

export interface LockEvent {
  kind: LockEventKind;
  lockId: string;
  amount: string | null;
  startTime: number | null;
  endTime: number | null;
  /** created: withdrawal wallet; transferred: the new one; withdrawn: who received. Lower case. */
  account: string | null;
  /** transferred: the previous withdrawal wallet; created: the creating wallet. Lower case. */
  fromAccount: string | null;
  /** created: the token (lower case). */
  token: string | null;
}

const lower = (value: unknown) => String(value).toLowerCase();

export function decodeLockLog(log: { topics: readonly string[]; data: string }): LockEvent | null {
  let event;
  try {
    event = decodeEventLog({
      abi: lockAbi,
      data: log.data as `0x${string}`,
      topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
    });
  } catch {
    return null;
  }
  const empty = { amount: null, startTime: null, endTime: null, account: null, fromAccount: null, token: null };
  switch (event.eventName) {
    case "LockCreated":
      return {
        ...empty,
        kind: "created",
        lockId: String(event.args.lockId),
        amount: String(event.args.amount),
        startTime: Number(event.args.startTime),
        endTime: Number(event.args.endTime),
        account: lower(event.args.owner),
        fromAccount: lower(event.args.creator),
        token: lower(event.args.token),
      };
    case "LockExtended":
      return {
        ...empty,
        kind: "extended",
        lockId: String(event.args.lockId),
        startTime: Number(event.args.startTime),
        endTime: Number(event.args.endTime),
      };
    case "LockTransferred":
      return {
        ...empty,
        kind: "transferred",
        lockId: String(event.args.lockId),
        account: lower(event.args.to),
        fromAccount: lower(event.args.from),
      };
    case "Withdrawn":
      return {
        ...empty,
        kind: "withdrawn",
        lockId: String(event.args.lockId),
        amount: String(event.args.amount),
        account: lower(event.args.to),
      };
    default:
      return null;
  }
}
