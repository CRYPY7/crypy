/**
 * Token and LP Lock: pure helpers shared by the browser and the server (unit-tested in token-lock.test.ts).
 * The unlock rule is the contract's own (CrypyLock._unlocked): nothing before `start`, everything from `end`, and a
 * straight line in between (a plain time lock has start = end).
 */

export interface LockTimes {
  /** Unix seconds. */
  start: number;
  end: number;
}

/** Tokens unlocked at `now` (seconds), as the contract computes it (rounded down). */
export function unlockedAt(amount: bigint, times: LockTimes, now: number): bigint {
  if (now >= times.end) return amount;
  if (now <= times.start) return 0n;
  return (amount * BigInt(now - times.start)) / BigInt(times.end - times.start);
}

export type LockStatus = "locked" | "unlocking" | "unlocked" | "closed";

/** "closed": everything was withdrawn. */
export function lockStatus(amount: bigint, withdrawn: bigint, times: LockTimes, now: number): LockStatus {
  if (amount > 0n && withdrawn >= amount) return "closed";
  if (now >= times.end) return "unlocked";
  if (now > times.start) return "unlocking";
  return "locked";
}

/** Midnight UTC of a yyyy-mm-dd date, in seconds; null for anything else. */
export function dateToSeconds(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) ? ms / 1000 : null;
}

export function secondsToDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/** The latest unlock date the form accepts (the contract allows far later; this keeps typos out). */
export const MAX_LOCK_YEARS = 100;

export type LockIssue =
  | "amountRequired"
  | "amountNumber"
  | "amountZero"
  | "amountTooMany"
  | "amountBalance"
  | "dateRequired"
  | "datePast"
  | "dateTooFar"
  | "dateOrder"
  | "ownerAddress";

export interface LockFormInput {
  /** Whole and decimal digits as typed ("1,000.5"). */
  amount: string;
  decimals: number;
  /** Raw balance of the connected wallet, when known. */
  balance: bigint | null;
  gradual: boolean;
  /** yyyy-mm-dd (UTC). */
  start: string;
  end: string;
  owner: string;
  now: number;
}

/** Parses a typed amount into token units; null when it isn't a plain number with at most `decimals` decimals. */
export function parseTokenAmount(text: string, decimals: number): bigint | null {
  const clean = text.replace(/[\s,_]/g, "");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.split(".");
  if (fraction.length > decimals) return null;
  return BigInt(whole!) * 10n ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/** The lock's times from the form: a time lock unlocks everything on the end date. */
export function formTimes(input: Pick<LockFormInput, "gradual" | "start" | "end">): LockTimes | null {
  const end = dateToSeconds(input.end);
  const start = input.gradual ? dateToSeconds(input.start) : end;
  return start === null || end === null ? null : { start, end };
}

export function validateLockForm(
  input: LockFormInput,
): { field: "amount" | "start" | "end" | "owner"; code: LockIssue }[] {
  const issues: { field: "amount" | "start" | "end" | "owner"; code: LockIssue }[] = [];
  const amount = input.amount.trim() === "" ? null : parseTokenAmount(input.amount, input.decimals);
  if (input.amount.trim() === "") issues.push({ field: "amount", code: "amountRequired" });
  else if (amount === null) issues.push({ field: "amount", code: "amountNumber" });
  else if (amount === 0n) issues.push({ field: "amount", code: "amountZero" });
  else if (amount >= 2n ** 255n) issues.push({ field: "amount", code: "amountTooMany" });
  else if (input.balance !== null && amount > input.balance) issues.push({ field: "amount", code: "amountBalance" });

  const latest = input.now + MAX_LOCK_YEARS * 365 * 86_400;
  const check = (field: "start" | "end", text: string) => {
    const seconds = dateToSeconds(text);
    if (seconds === null) issues.push({ field, code: "dateRequired" });
    else if (seconds <= input.now) issues.push({ field, code: "datePast" });
    else if (seconds > latest) issues.push({ field, code: "dateTooFar" });
    return seconds;
  };
  const end = check("end", input.end);
  if (input.gradual) {
    const start = check("start", input.start);
    if (start !== null && end !== null && start >= end && !issues.some((i) => i.field === "start"))
      issues.push({ field: "end", code: "dateOrder" });
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(input.owner.trim()) || /^0x0{40}$/i.test(input.owner.trim()))
    issues.push({ field: "owner", code: "ownerAddress" });
  return issues;
}

/** Points of the unlock line for a chart, as fractions 0…1 of the time axis and of the amount. */
export function schedulePoints(times: LockTimes, from: number): { x: number; y: number }[] {
  const to = times.end;
  const span = Math.max(1, to - from);
  const at = (t: number) => Math.min(1, Math.max(0, (t - from) / span));
  // A gradual unlock that began before the axis starts: the line starts at the share already unlocked then, like
  // unlockedAt. (Callers start the axis at or before the unlock start, so the line stays at 0% until that date.)
  if (times.start < from && times.start !== times.end) {
    const already = Math.min(1, (from - times.start) / (times.end - times.start));
    return [
      { x: 0, y: already },
      { x: 0, y: already },
      { x: 1, y: 1 },
    ];
  }
  return [
    { x: 0, y: 0 },
    { x: at(times.start), y: 0 },
    ...(times.start === times.end ? [{ x: at(times.end), y: 1 }] : []),
    { x: 1, y: 1 },
  ];
}
