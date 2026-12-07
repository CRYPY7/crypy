import { describe, expect, it } from "vitest";
import { encodeAbiParameters, pad, toFunctionSelector } from "viem";
import { TIMELOCK_EVENTS, operationStatus, parseTimelockLogs, type RawTimelockLog } from "@/lib/timelock/types";

const TL_TARGET = "0x" + "12".repeat(20);
const ID = "0x" + "ab".repeat(32);
const TX = "0x" + "cd".repeat(32);
const sel = (s: string) => toFunctionSelector(s);

const log = (topics: string[], data: string, block = 10): RawTimelockLog => ({
  topics,
  data,
  blockNumber: `0x${block.toString(16)}`,
  transactionHash: TX,
});

const ozScheduled = (calldata: `0x${string}`, delay: bigint, index = 0n, block = 10) =>
  log(
    [TIMELOCK_EVENTS.callScheduled, ID, pad(`0x${index.toString(16)}`, { size: 32 })],
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }, { type: "bytes" }, { type: "bytes32" }, { type: "uint256" }],
      [TL_TARGET as `0x${string}`, 5n, calldata, `0x${"00".repeat(32)}`, delay],
    ),
    block,
  );

const compoundQueued = (signature: string, eta: bigint, value = 0n) =>
  log(
    [TIMELOCK_EVENTS.queueTransaction, ID, pad(TL_TARGET as `0x${string}`, { size: 32 })],
    encodeAbiParameters(
      [{ type: "uint256" }, { type: "string" }, { type: "bytes" }, { type: "uint256" }],
      [value, signature, "0x1234", eta],
    ),
  );

describe("timelock inspector (F-174)", () => {
  it("reads OpenZeppelin CallScheduled and marks sensitive calls", () => {
    const upgrade = `${sel("upgradeTo(address)")}${"00".repeat(32)}` as `0x${string}`;
    const r = parseTimelockLogs("openzeppelin", [ozScheduled(upgrade, 172_800n)], toFunctionSelector);
    expect(r.scheduled).toHaveLength(1);
    expect(r.scheduled[0]).toMatchObject({
      id: ID,
      target: TL_TARGET,
      value: "5",
      selector: "0x3659cfe6",
      signature: null,
      sensitive: true,
      delay: 172_800,
      scheduledTx: TX,
    });
  });

  it("collects executed and cancelled ids and skips malformed logs", () => {
    const r = parseTimelockLogs(
      "openzeppelin",
      [
        log([TIMELOCK_EVENTS.cancelled, ID], "0x"),
        log([TIMELOCK_EVENTS.callExecuted, ID, pad("0x0", { size: 32 })], "0x"),
        log([TIMELOCK_EVENTS.callScheduled, ID], "0x"),
        log([TIMELOCK_EVENTS.callScheduled, "0x12", "0x0"], "0x"),
      ],
      toFunctionSelector,
    );
    expect(r.scheduled).toHaveLength(0);
    expect(r.cancelled.has(ID)).toBe(true);
    expect(r.executed.has(ID)).toBe(true);
  });

  it("reads Compound QueueTransaction with its signature text and eta", () => {
    const r = parseTimelockLogs(
      "compound",
      [compoundQueued("transferOwnership(address)", 2_000n, 7n)],
      toFunctionSelector,
    );
    expect(r.scheduled[0]).toMatchObject({
      target: TL_TARGET,
      value: "7",
      signature: "transferOwnership(address)",
      selector: "0xf2fde38b",
      sensitive: true,
      eta: 2_000,
    });
  });

  it("drops a signature text that isn't a plain function signature", () => {
    const r = parseTimelockLogs("compound", [compoundQueued("<script>alert(1)</script>", 2_000n)], toFunctionSelector);
    expect(r.scheduled[0]!.signature).toBeNull();
    // The data then holds only the arguments, so no selector is guessed from it.
    expect(r.scheduled[0]!.selector).toBeNull();
  });

  it("works out each state from the contract's answer", () => {
    const op = parseTimelockLogs("compound", [compoundQueued("pause()", 2_000n)], toFunctionSelector).scheduled[0]!;
    const seen = { executed: new Set<string>(), cancelled: new Set<string>() };
    expect(operationStatus("openzeppelin", op, 0n, seen, 1_000, null).status).toBe("cancelled");
    expect(operationStatus("openzeppelin", op, 1n, seen, 1_000, null).status).toBe("executed");
    expect(operationStatus("openzeppelin", op, 1_500n, seen, 1_000, null)).toEqual({
      status: "waiting",
      readyAt: 1_500,
    });
    expect(operationStatus("openzeppelin", op, 500n, seen, 1_000, null).status).toBe("ready");
    expect(operationStatus("openzeppelin", op, null, seen, 1_000, null).status).toBe("unknown");
    expect(operationStatus("compound", op, true, seen, 1_000, 600).status).toBe("waiting");
    expect(operationStatus("compound", op, true, seen, 2_500, 600).status).toBe("ready");
    expect(operationStatus("compound", op, true, seen, 3_000, 600).status).toBe("expired");
    expect(operationStatus("compound", op, false, { ...seen, executed: new Set([ID]) }, 3_000, 600).status).toBe(
      "executed",
    );
    expect(operationStatus("compound", op, false, seen, 3_000, 600).status).toBe("unknown");
  });
});
