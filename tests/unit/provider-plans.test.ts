import { beforeEach, describe, expect, it } from "vitest";
import { PROVIDER_PLANS, planCost, planLimitToday } from "@/server/chains/evm/provider-plans";
import {
  budgetExhausted,
  budgetShareUsed,
  extraLimitToday,
  isQuotaRefusal,
  noteQuotaUsedUp,
  recordUsage,
  resetUsage,
  setPlanMonthUsage,
  usageSnapshot,
} from "@/server/chains/evm/providers";
import { resetProviderPace, takeProviderNow } from "@/server/chains/evm/provider-pace";

const dec5 = Date.UTC(2026, 11, 5, 9);

describe("free plans of the extra providers (U4)", () => {
  beforeEach(() => resetUsage());

  it("uses each provider's published plan and method costs", () => {
    expect(PROVIDER_PLANS["nodereal.io"]).toMatchObject({ amount: 10_000_000, period: "month", perSecond: 150 });
    expect(PROVIDER_PLANS["ankr.com"]).toMatchObject({ amount: 200_000_000, defaultCost: 200 });
    expect(PROVIDER_PLANS["infura.io"]).toMatchObject({ amount: 3_000_000, period: "day", perSecond: 500 });
    expect(PROVIDER_PLANS["drpc.live"]).toMatchObject({ amount: 50_000_000 });
    expect(PROVIDER_PLANS["chainstack.com"]).toMatchObject({ amount: 3_000_000, perSecond: 25 });
    expect(planCost(PROVIDER_PLANS["infura.io"]!, "eth_getLogs")).toBe(255);
    expect(planCost(PROVIDER_PLANS["infura.io"]!, "eth_call")).toBe(80);
    expect(planCost(PROVIDER_PLANS["nodereal.io"]!, "eth_getLogs")).toBe(50);
  });

  it("spreads a monthly plan over the days left, and keeps 90% of a daily plan", () => {
    const ankr = PROVIDER_PLANS["ankr.com"]!;
    // 31 days in December; nothing spent before the 5th: (180M) / 27 days left.
    expect(planLimitToday(ankr, 0, dec5)).toBe(Math.floor((200_000_000 * 0.9) / 27));
    // Unknown earlier use: 90% of a normal day.
    expect(planLimitToday(ankr, null, dec5)).toBe(Math.floor(Math.floor(200_000_000 / 31) * 0.9));
    // Never more than twice a normal day, never below zero.
    expect(planLimitToday(ankr, -1e12, dec5)).toBe(Math.floor(200_000_000 / 31) * 2);
    expect(planLimitToday(ankr, 1e12, dec5)).toBe(0);
    expect(planLimitToday(PROVIDER_PLANS["infura.io"]!, null, dec5)).toBe(2_700_000);
  });

  it("counts an extra provider in its own units and stops at today's share", () => {
    const infura = { name: "infura.io", kind: "extra" as const, url: "https://x.invalid" };
    const limit = extraLimitToday(infura);
    expect(limit).toBe(2_700_000);
    const calls = Math.ceil(limit / 255);
    for (let i = 0; i < calls - 1; i++) recordUsage(infura, "eth_getLogs");
    expect(budgetExhausted(infura)).toBe(false);
    recordUsage(infura, "eth_getLogs");
    expect(budgetExhausted(infura)).toBe(true);
    expect(budgetShareUsed(infura)).toBeGreaterThanOrEqual(1);
    expect(usageSnapshot().find((u) => u.provider === "infura.io")).toMatchObject({
      requests: calls,
      units: calls * 255,
      unit: "credits",
      plan: { period: "day", amount: 3_000_000 },
    });
  });

  it("uses what was spent earlier this month", () => {
    const nodereal = { name: "nodereal.io", kind: "extra" as const, url: "https://x.invalid" };
    const day = new Date().toISOString().slice(0, 10);
    setPlanMonthUsage(day, "nodereal.io", 9_000_000);
    expect(extraLimitToday(nodereal)).toBe(0);
    expect(budgetExhausted(nodereal)).toBe(true);
  });

  it("skips a provider for the day once it says its quota is used up (U11)", () => {
    const ankr = { name: "ankr.com", kind: "extra" as const, url: "https://x.invalid" };
    expect(budgetExhausted(ankr)).toBe(false);
    noteQuotaUsedUp(ankr);
    expect(budgetExhausted(ankr)).toBe(true);
    expect(usageSnapshot().length).toBeGreaterThanOrEqual(0);
  });

  it("tells a quota refusal from a per-second limit", () => {
    const http = (status: number, details = "") =>
      Object.assign(new Error("HTTP request failed."), { name: "HttpRequestError", status, details });
    expect(isQuotaRefusal(http(402))).toBe(true);
    expect(isQuotaRefusal(http(429, "daily request limit reached"))).toBe(true);
    expect(isQuotaRefusal(new Error("You have exceeded your daily credit limit"))).toBe(true);
    expect(isQuotaRefusal(http(429, "Too many requests"))).toBe(false);
    // Alchemy: the month's capacity or the dashboard's usage limit, not its per-second limit.
    expect(isQuotaRefusal(http(429, "Monthly capacity limit exceeded. Visit the dashboard"))).toBe(true);
    expect(isQuotaRefusal(http(429, "Usage limit reached for this app"))).toBe(true);
    expect(isQuotaRefusal(http(429, "Your app has exceeded its compute units per second capacity"))).toBe(false);
    expect(isQuotaRefusal(new Error("execution reverted"))).toBe(false);
  });
});

describe("per-second limits of the extra providers", () => {
  beforeEach(() => resetProviderPace());

  it("lets a second's worth through, then sends the rest elsewhere until it refills", () => {
    const now = 1_000_000;
    // Chainstack: 25 requests a second, CRYPY keeps to 80% = 20.
    let taken = 0;
    while (takeProviderNow("chainstack.com", 25, 1, now)) taken += 1;
    expect(taken).toBe(20);
    expect(takeProviderNow("chainstack.com", 25, 1, now + 100)).toBe(true);
    expect(takeProviderNow("chainstack.com", 25, 1, now + 100)).toBe(true);
    expect(takeProviderNow("chainstack.com", 25, 1, now + 100)).toBe(false);
  });
});

describe("background work and the extra plans (U14)", () => {
  beforeEach(() => resetUsage());

  it("stops background work at 30% of a plan's day, visitors keep the rest", async () => {
    const { runInBackground } = await import("@/server/background");
    const chainstack = { name: "chainstack.com", kind: "extra" as const, url: "https://x.invalid" };
    const limit = extraLimitToday(chainstack);
    for (let i = 0; i < Math.ceil(limit * 0.3); i++) recordUsage(chainstack, "eth_call");
    expect(runInBackground(() => budgetExhausted(chainstack))).toBe(true);
    expect(budgetExhausted(chainstack)).toBe(false);
  });
});
