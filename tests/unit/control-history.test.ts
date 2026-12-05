/** F-063 owner and upgrade history: change search by halving, labels, recent changes and event matching. */
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { type ControlChange, changeLabel, changePoints, recentChanges } from "@/lib/security/control-history";
import { EVENTS, type RawLog, changesFromEvents, matchEvent } from "@/server/chains/evm/control-history";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const ZERO = "0x0000000000000000000000000000000000000000";
const topic = (a: string) => `0x${"0".repeat(24)}${a.slice(2)}`;

/** A value timeline: [fromBlock, value] steps; before the first step there's no contract (null). */
function timeline(steps: [number, string | null][]) {
  let reads = 0;
  const read = async (block: bigint) => {
    reads++;
    let value: string | null = null;
    for (const [from, v] of steps) if (block >= BigInt(from)) value = v;
    return value;
  };
  return { read, reads: () => reads };
}

describe("changePoints", () => {
  it("finds every change, newest first, back to the first setting", async () => {
    const tl = timeline([
      [1_000, A],
      [50_000, B],
      [90_000, ZERO],
    ]);
    const { changes, complete } = await changePoints(tl.read, 100_000n, ZERO);
    expect(complete).toBe(true);
    expect(changes).toEqual([
      { block: 90_000n, from: B, to: ZERO },
      { block: 50_000n, from: A, to: B },
      { block: 1_000n, from: null, to: A },
    ]);
    // About log2(100,000) ≈ 17 reads per change.
    expect(tl.reads()).toBeLessThanOrEqual(3 * 17);
  });

  it("a value that is null now has no history to trace", async () => {
    const tl = timeline([[10, A]]);
    expect(await changePoints(tl.read, 100n, null)).toEqual({ changes: [], complete: true });
    expect(tl.reads()).toBe(0);
  });

  it("stops at the change limit, the read budget or the stop signal, and says so", async () => {
    const steps: [number, string][] = Array.from({ length: 8 }, (_, i) => [
      1_000 * (i + 1),
      `0x${String(i + 1).repeat(40)}`,
    ]);
    const last = steps[7]![1];
    const many = timeline(steps);
    const limited = await changePoints(many.read, 10_000n, last, { maxChanges: 3 });
    expect(limited).toMatchObject({ complete: false });
    expect(limited.changes).toHaveLength(3);
    expect((await changePoints(timeline(steps).read, 10_000n, last, { budget: 5 })).complete).toBe(false);
    expect((await changePoints(timeline(steps).read, 10_000n, last, { stop: () => true })).changes).toEqual([]);
  });

  it("reader errors are not taken as 'no value'", async () => {
    await expect(
      changePoints(
        async () => {
          throw new Error("node down");
        },
        100n,
        A,
      ),
    ).rejects.toThrow("node down");
  });
});

describe("labels and recent changes", () => {
  const c = (over: Partial<ControlChange>): ControlChange => ({
    kind: "owner",
    block: 1,
    time: 1_000_000,
    from: A,
    to: B,
    tx: null,
    event: null,
    ...over,
  });

  it("names each kind of change", () => {
    expect(changeLabel(c({ from: null }))).toBe("created");
    expect(changeLabel(c({ from: ZERO }))).toBe("created");
    expect(changeLabel(c({}))).toBe("transferred");
    expect(changeLabel(c({ to: ZERO }))).toBe("renounced");
    expect(changeLabel(c({ to: "0x000000000000000000000000000000000000dEaD" }))).toBe("renounced");
    expect(changeLabel(c({ kind: "implementation" }))).toBe("upgraded");
    expect(changeLabel(c({ kind: "implementation", from: null, fromUnknown: true }))).toBe("upgraded");
    expect(changeLabel(c({ kind: "implementation", from: null }))).toBe("created");
    expect(changeLabel(c({ kind: "admin" }))).toBe("adminChanged");
    expect(changeLabel(c({ to: null }))).toBe("removed");
    // Every label has a text.
    const labels = messages.entity.tokenSecurity.history.label;
    for (const key of ["transferred", "renounced", "upgraded", "adminChanged", "removed", "createdOwner"])
      expect(labels).toHaveProperty(key);
  });

  it("recent: changes in the last 30 days other than the first setting", () => {
    const now = 1_000_000 + 10 * 86_400;
    const history = {
      changes: [c({}), c({ from: null }), c({ time: now - 31 * 86_400 }), c({ time: null })],
    };
    expect(recentChanges(history, now)).toHaveLength(1);
  });
});

describe("events", () => {
  const log = (topics: string[], data = "0x", block = 7): RawLog => ({
    address: A,
    topics,
    data,
    transactionHash: "0xABC",
    blockNumber: `0x${block.toString(16)}`,
  });

  it("matches indexed and non-indexed events (OpenZeppelin, ZeppelinOS / USDC)", () => {
    const owned = log([EVENTS.OwnershipTransferred, topic(A), topic(B)]);
    expect(matchEvent([owned], "owner", B)).toEqual({ tx: "0xabc", event: "OwnershipTransferred" });
    expect(matchEvent([owned], "owner", A)).toBeNull();
    const ownedData = log([EVENTS.OwnershipTransferred], `0x${topic(A).slice(2)}${topic(B).slice(2)}`);
    expect(matchEvent([ownedData], "owner", B)?.event).toBe("OwnershipTransferred");
    expect(matchEvent([log([EVENTS.Upgraded, topic(B)])], "implementation", B)?.event).toBe("Upgraded");
    expect(matchEvent([log([EVENTS.Upgraded], topic(B))], "implementation", B)?.event).toBe("Upgraded");
    const admin = log([EVENTS.AdminChanged], `0x${topic(A).slice(2)}${topic(B).slice(2)}`);
    expect(matchEvent([admin], "admin", B)?.event).toBe("AdminChanged");
    expect(matchEvent([admin], "implementation", B)).toBeNull();
  });

  it("reads changes from recent events, newest first; an upgrade's earlier code is unknown", () => {
    const list = changesFromEvents([
      log([EVENTS.OwnershipTransferred, topic(ZERO), topic(A)], "0x", 5),
      log([EVENTS.Upgraded, topic(B)], "0x", 9),
      log(["0xdeadbeef", topic(A)], "0x", 10),
    ]);
    expect(list).toEqual([
      { kind: "implementation", block: 9, from: null, fromUnknown: true, to: B, tx: "0xabc", event: "Upgraded" },
      { kind: "owner", block: 5, from: ZERO, to: A, tx: "0xabc", event: "OwnershipTransferred" },
    ]);
  });
});
