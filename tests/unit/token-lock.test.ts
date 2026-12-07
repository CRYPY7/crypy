import { afterAll, describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics } from "viem";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { decodeLockLog } from "@/lib/token-lock/events";
import {
  dateToSeconds,
  formTimes,
  lockStatus,
  parseTokenAmount,
  schedulePoints,
  secondsToDate,
  unlockedAt,
  validateLockForm,
} from "@/lib/token-lock/schedule";

process.env.PGLITE_DIR = "memory";
const store = await import("@/server/token-lock/store");
const { resetDb } = await import("@/server/db/client");
afterAll(() => resetDb());

const ME = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x2222222222222222222222222222222222222222";
const NOW = 1_800_000_000;

describe("unlock schedule", () => {
  const times = { start: 1_000, end: 2_000 };

  it("unlocks nothing before the start, a straight line between, everything from the end", () => {
    expect(unlockedAt(1000n, times, 500)).toBe(0n);
    expect(unlockedAt(1000n, times, 1_000)).toBe(0n);
    expect(unlockedAt(1000n, times, 1_250)).toBe(250n);
    expect(unlockedAt(1000n, times, 1_999)).toBe(999n);
    expect(unlockedAt(1000n, times, 2_000)).toBe(1000n);
    // A plain time lock (start = end) unlocks everything at once.
    expect(unlockedAt(1000n, { start: 2_000, end: 2_000 }, 1_999)).toBe(0n);
    expect(unlockedAt(1000n, { start: 2_000, end: 2_000 }, 2_000)).toBe(1000n);
  });

  it("names the lock's status", () => {
    expect(lockStatus(1000n, 0n, times, 900)).toBe("locked");
    expect(lockStatus(1000n, 0n, times, 1_500)).toBe("unlocking");
    expect(lockStatus(1000n, 400n, times, 2_500)).toBe("unlocked");
    expect(lockStatus(1000n, 1000n, times, 2_500)).toBe("closed");
  });

  it("draws a flat line, then a slope or a step", () => {
    expect(schedulePoints({ start: 50, end: 100 }, 0)).toEqual([
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
    ]);
    // A gradual lock whose unlocking starts later than today stays flat at 0% until the start date, then rises in
    // a straight line, like the contract (lock page: the axis starts at creation; form: today).
    const day = 86_400;
    const created = 1_800_000_000;
    const gradual = { start: created + 30 * day, end: created + 120 * day };
    const points = schedulePoints(gradual, created);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 0.25, y: 0 },
      { x: 1, y: 1 },
    ]);
    for (const p of points.slice(0, 2))
      expect(Number(unlockedAt(1_000n, gradual, created + p.x * 120 * day)), String(p.x)).toBe(0);
    expect(unlockedAt(1_000n, gradual, created + 75 * day)).toBe(500n);
    // An axis that starts after the unlock began: the line starts at the share already unlocked.
    expect(schedulePoints({ start: 0, end: 100 }, 50)).toEqual([
      { x: 0, y: 0.5 },
      { x: 0, y: 0.5 },
      { x: 1, y: 1 },
    ]);
    expect(schedulePoints({ start: 100, end: 100 }, 0)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ]);
  });
});

describe("lock form", () => {
  it("reads dates as midnight UTC", () => {
    expect(dateToSeconds("2027-01-01")).toBe(Date.UTC(2027, 0, 1) / 1000);
    expect(dateToSeconds("2027-1-1")).toBeNull();
    expect(secondsToDate(Date.UTC(2027, 5, 30) / 1000)).toBe("2027-06-30");
    expect(formTimes({ gradual: false, start: "2027-01-01", end: "2028-01-01" })).toEqual({
      start: Date.UTC(2028, 0, 1) / 1000,
      end: Date.UTC(2028, 0, 1) / 1000,
    });
  });

  it("parses amounts without floating point", () => {
    expect(parseTokenAmount("1,000.5", 18)).toBe(1000500000000000000000n);
    expect(parseTokenAmount("0.000001", 6)).toBe(1n);
    expect(parseTokenAmount("0.0000001", 6)).toBeNull();
    expect(parseTokenAmount("1e5", 18)).toBeNull();
    expect(parseTokenAmount("-1", 18)).toBeNull();
  });

  const input = {
    amount: "100",
    decimals: 18,
    balance: 1000n * 10n ** 18n,
    gradual: true,
    start: "2027-06-01",
    end: "2028-06-01",
    owner: ME,
    now: NOW,
  };
  const codes = (over: Partial<typeof input>) => validateLockForm({ ...input, ...over }).map((i) => i.code);

  it("accepts a valid lock", () => {
    expect(codes({})).toEqual([]);
  });

  it("explains every problem", () => {
    expect(codes({ amount: "" })).toEqual(["amountRequired"]);
    expect(codes({ amount: "abc" })).toEqual(["amountNumber"]);
    expect(codes({ amount: "0" })).toEqual(["amountZero"]);
    expect(codes({ amount: "1001" })).toEqual(["amountBalance"]);
    expect(codes({ start: "2020-01-01" })).toEqual(["datePast"]);
    expect(codes({ end: "2027-05-01" })).toEqual(["dateOrder"]);
    expect(codes({ end: "2200-01-01" })).toEqual(["dateTooFar"]);
    expect(codes({ end: "" })).toEqual(["dateRequired"]);
    expect(codes({ owner: "0x0000000000000000000000000000000000000000" })).toEqual(["ownerAddress"]);
    expect(codes({ owner: "me" })).toEqual(["ownerAddress"]);
    // A time lock has no start date to check.
    expect(codes({ gradual: false, start: "" })).toEqual([]);
  });
});

describe("lock events", () => {
  const log = (eventName: string, args: Record<string, unknown>, data: { types: string[]; values: unknown[] }) => ({
    topics: encodeEventTopics({ abi: lockAbi, eventName: eventName as "LockCreated", args: args as never }) as string[],
    data: encodeAbiParameters(
      data.types.map((type) => ({ type })),
      data.values,
    ),
  });

  it("decodes the four history events", () => {
    const created = decodeLockLog(
      log(
        "LockCreated",
        { lockId: 42n, token: TOKEN, owner: ME },
        {
          types: ["address", "uint256", "uint256", "uint256", "uint256", "bool"],
          values: [ME, 5n, 1000n, 2000n, 1n, false],
        },
      ),
    );
    expect(created).toMatchObject({
      kind: "created",
      lockId: "42",
      amount: "5",
      startTime: 1000,
      endTime: 2000,
      account: ME,
      fromAccount: ME,
      token: TOKEN,
    });
    expect(
      decodeLockLog(log("LockExtended", { lockId: 42n }, { types: ["uint256", "uint256"], values: [3000n, 4000n] })),
    ).toMatchObject({ kind: "extended", startTime: 3000, endTime: 4000 });
    expect(
      decodeLockLog(log("LockTransferred", { lockId: 42n, from: ME, to: TOKEN }, { types: [], values: [] })),
    ).toMatchObject({ kind: "transferred", account: TOKEN, fromAccount: ME });
    expect(
      decodeLockLog(log("Withdrawn", { lockId: 42n, to: ME }, { types: ["uint256"], values: [7n] })),
    ).toMatchObject({
      kind: "withdrawn",
      amount: "7",
      account: ME,
    });
  });

  it("ignores admin events and anything else", () => {
    expect(decodeLockLog(log("FeeUpdated", {}, { types: ["uint256"], values: [1n] }))).toBeNull();
    expect(decodeLockLog({ topics: [`0x${"00".repeat(32)}`], data: "0x" })).toBeNull();
  });
});

describe("lock history store", () => {
  it("saves each event once and lists one lock's history in order", async () => {
    const base = {
      chain: "bsc",
      lock: "0x6666666666666666666666666666666666666666",
      lockId: "42",
      amount: null,
      startTime: null,
      endTime: null,
      account: null,
      fromAccount: null,
      token: null,
      at: new Date("2026-12-05T10:00:00Z"),
    };
    await store.saveLockEvent({
      ...base,
      kind: "withdrawn",
      amount: "7",
      txHash: `0x${"bb".repeat(32)}`,
      logIndex: 1,
      block: 20n,
    });
    await store.saveLockEvent({
      ...base,
      kind: "created",
      amount: "9",
      txHash: `0x${"aa".repeat(32)}`,
      logIndex: 3,
      block: 10n,
    });
    await store.saveLockEvent({
      ...base,
      kind: "created",
      amount: "9",
      txHash: `0x${"aa".repeat(32)}`,
      logIndex: 3,
      block: 10n,
    });
    await store.saveLockEvent({
      ...base,
      lockId: "43",
      kind: "created",
      txHash: `0x${"cc".repeat(32)}`,
      logIndex: 0,
      block: 11n,
    });
    const history = await store.lockHistory("bsc", base.lock.toUpperCase().replace("0X", "0x"), "42");
    expect(history.map((h) => h.kind)).toEqual(["created", "withdrawn"]);
    expect(await store.readLockCursor("bsc")).toBeNull();
    await store.saveLockCursor("bsc", 123n);
    expect(await store.readLockCursor("bsc")).toBe(123n);
  });
});
