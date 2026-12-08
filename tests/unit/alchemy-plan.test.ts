/** Alchemy Pay As You Go (2026-12-08): the month's units from a USD budget, the pace, and the monthly warnings. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FREE_MONTHLY_CU, alchemyPlanFrom, unitsToUsd } from "@/server/chains/evm/alchemy-plan";
import { alchemyDailyLimit } from "@/server/chains/evm/alchemy-budget";

vi.mock("server-only", () => ({}));

describe("Alchemy plan", () => {
  it("Pay As You Go: $50 at $0.525 per million units is about 95.2M units; wide log searches; 8,000 CU/s", () => {
    const plan = alchemyPlanFrom({ plan: "payg", budgetUsd: 50, usdPerMillion: 0.525 });
    expect(plan).toEqual({
      plan: "payg",
      monthlyUnits: 95_238_095,
      usdPerMillion: 0.525,
      budgetUsd: 50,
      cuPerSecond: 8_000,
      wideLogs: true,
    });
    expect(unitsToUsd(plan.monthlyUnits, 0.525)).toBe(50);
  });

  it("ALCHEMY_MONTHLY_CU wins and its cost is shown; the free plan keeps 30M units, 250 CU/s and 10-block searches", () => {
    expect(
      alchemyPlanFrom({ plan: "payg", budgetUsd: 50, usdPerMillion: 0.525, monthlyOverride: 95_000_000 }),
    ).toMatchObject({
      monthlyUnits: 95_000_000,
      budgetUsd: 49.88,
    });
    expect(alchemyPlanFrom({ plan: "free", budgetUsd: 50, usdPerMillion: 0.525 })).toEqual({
      plan: "free",
      monthlyUnits: FREE_MONTHLY_CU,
      usdPerMillion: null,
      budgetUsd: null,
      cuPerSecond: 250,
      wideLogs: false,
    });
    expect(
      alchemyPlanFrom({ plan: "payg", budgetUsd: 50, usdPerMillion: 0.525, perSecondOverride: 20_000 }).cuPerSecond,
    ).toBe(20_000);
  });

  it("the month is spread over the days left, at most twice a normal day, and stops at 90% of the budget", () => {
    const monthly = 95_238_095;
    const now = Date.UTC(2026, 11, 8, 12);
    // A normal December day: 95.2M / 31.
    const normal = Math.floor(monthly / 31);
    // Early in the month, twice a normal day is more than 90% of the budget spread over 24 days.
    expect(alchemyDailyLimit({ monthly, usedEarlierThisMonth: 0, now })).toBe(
      Math.min(normal * 2, Math.floor((monthly * 0.9) / 24)),
    );
    // On the last day, an unspent budget is capped at twice a normal day.
    expect(alchemyDailyLimit({ monthly, usedEarlierThisMonth: 0, now: Date.UTC(2026, 11, 31, 12) })).toBe(normal * 2);
    expect(alchemyDailyLimit({ monthly, usedEarlierThisMonth: 40_000_000, now })).toBe(
      Math.floor((monthly * 0.9 - 40_000_000) / 24),
    );
    expect(alchemyDailyLimit({ monthly, usedEarlierThisMonth: Math.ceil(monthly * 0.9), now })).toBe(0);
  });
});

describe("monthly Alchemy warnings to the admins", () => {
  beforeEach(async () => (await import("@/server/health/budget-watch")).resetBudgetWatch());

  it("50%, 80% and 100% of the site's share, once each per month, only the highest step passed", async () => {
    const { newMonthStep, monthMessage } = await import("@/server/health/budget-watch");
    const line = (spent: number) => ({ spent, allowance: 1_000_000, usdPerMillion: 0.525 });
    expect(newMonthStep(line(400_000), "2026-12")).toBeNull();
    expect(newMonthStep(line(500_000), "2026-12")).toBe(0.5);
    expect(newMonthStep(line(600_000), "2026-12")).toBeNull();
    expect(newMonthStep(line(1_000_000), "2026-12")).toBe(1);
    expect(newMonthStep(line(1_000_000), "2026-12")).toBeNull();
    // A new month starts over.
    expect(newMonthStep(line(850_000), "2027-01")).toBe(0.8);
    expect(monthMessage(line(800_000), 0.8).what).toBe(
      "has used 80% of this month's budget for the site (800,000 ($0.42) of 1,000,000 ($0.53) units).",
    );
    expect(monthMessage(line(1_000_000), 1).what).toContain("the free nodes answer");
  });
});
