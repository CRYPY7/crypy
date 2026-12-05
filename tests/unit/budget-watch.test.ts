import { beforeEach, describe, expect, it } from "vitest";
import { budgetMessage, newSteps, resetBudgetWatch } from "@/server/health/budget-watch";

const line = (used: number) => ({ provider: "ankr.com", used, limit: 1_000, unit: "credits" });

describe("free-plan warnings to the admins (U12)", () => {
  beforeEach(() => resetBudgetWatch());

  it("warns once per step and day, and only for the highest step passed", () => {
    expect(newSteps([line(500)], "2026-12-05")).toEqual([]);
    expect(newSteps([line(700)], "2026-12-05").map((s) => s.step)).toEqual([0.7]);
    expect(newSteps([line(800)], "2026-12-05")).toEqual([]);
    expect(newSteps([line(1_200)], "2026-12-05").map((s) => s.step)).toEqual([1]);
    expect(newSteps([line(1_200)], "2026-12-05")).toEqual([]);
    // A new day starts again; jumping straight past 90% sends one message, not two.
    expect(newSteps([line(950)], "2026-12-06").map((s) => s.step)).toEqual([0.9]);
    expect(newSteps([line(960)], "2026-12-06")).toEqual([]);
  });

  it("says how much of the share is used, in the plan's unit", () => {
    expect(budgetMessage({ ...line(900), step: 0.9 }).what).toBe(
      "has used 90% of today's share of its free plan (900 of 1,000 credits).",
    );
    expect(budgetMessage({ ...line(1_000), step: 1 }).what).toContain("other providers answer until midnight UTC");
  });
});
