import { describe, expect, it } from "vitest";
import { describeProcesses, extraWebsites, type ProcessMemory } from "@/lib/health/process-memory";

const now = 10_000_000;
const report = (name: string, rssMb: number, ageMs = 0): ProcessMemory => ({
  name,
  rssMb,
  heapMb: rssMb / 2,
  heapLimitMb: 512,
  at: now - ageMs,
});

describe("process memory reports", () => {
  it("lists fresh reports, biggest first", () => {
    const text = describeProcesses([report("worker", 300), report("3001", 620), report("main", 50, 10 * 60_000)], now);
    expect(text).toBe("website 3001 620 MB, worker 300 MB");
  });

  it("is empty without fresh reports", () => {
    expect(describeProcesses([report("worker", 300, 4 * 60_000)], now)).toBe("");
  });

  it("names a second website instance still running", () => {
    expect(
      extraWebsites([report("3000", 500, 30_000), report("3001", 600, 5_000), report("worker", 300)], now),
    ).toEqual(["3000"]);
  });

  it("ignores an instance that stopped reporting after an update", () => {
    expect(extraWebsites([report("3000", 500, 2 * 60_000), report("3001", 600)], now)).toEqual([]);
  });
});
