import { describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/plans/plans";
import { meter, proPeriodDays, relativeTime, TODAY_COUNTERS, totalPaidCents } from "@/lib/plans/today";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 12);
const iso = (ms: number) => new Date(ms).toISOString();
const pay = (product: string, days: number, at: number, status = "paid") => ({
  product,
  status,
  paidAt: iso(at),
  createdAt: iso(at),
  creditedDays: days,
});

describe("Plan and usage: Today tiles", () => {
  it("every tile counts against a real plan limit", () => {
    for (const c of TODAY_COUNTERS) expect(typeof LIMITS.pro[c.limit]).toBe("number");
    expect(new Set(TODAY_COUNTERS.map((c) => c.feature)).size).toBe(TODAY_COUNTERS.length);
  });

  it("meter: used of limit, no limit, or not on the plan", () => {
    expect(meter(3, 10)).toEqual({ kind: "limited", used: 3, max: 10, ratio: 0.3 });
    expect(meter(14, 10)).toEqual({ kind: "limited", used: 10, max: 10, ratio: 1 });
    expect(meter(4, Infinity)).toEqual({ kind: "unlimited", used: 4 });
    expect(meter(0, 0)).toEqual({ kind: "not-included" });
  });
});

describe("Plan and usage: Pro period", () => {
  it("a renewal made while Pro is active extends the same period", () => {
    const until = iso(NOW + 393 * DAY);
    const payments = [pro("pro-year", 365, NOW - DAY), pro("pro-month", 30, NOW - 2 * DAY)];
    expect(proPeriodDays(until, payments)).toBe(395);
  });

  it("an older, finished Pro period isn't counted", () => {
    const until = iso(NOW + 25 * DAY);
    const payments = [pro("pro-month", 30, NOW - 5 * DAY), pro("pro-year", 365, NOW - 500 * DAY)];
    expect(proPeriodDays(until, payments)).toBe(30);
  });

  it("no paid Pro payment: no bar (never a made-up period)", () => {
    const until = iso(NOW + 30 * DAY);
    expect(proPeriodDays(until, [])).toBeNull();
    expect(proPeriodDays(until, [pro("scan-credits", 0, NOW), pro("pro-month", 30, NOW, "failed")])).toBeNull();
  });
});

describe("Plan and usage: activity and payments", () => {
  it("relative time with Intl", () => {
    expect(relativeTime(iso(NOW - 3 * 3_600_000), "en", NOW)).toBe("3 hours ago");
    expect(relativeTime(iso(NOW - DAY), "en", NOW)).toBe("yesterday");
    expect(relativeTime(iso(NOW - 30_000), "en", NOW)).toBe("30 seconds ago");
  });

  it("total paid counts paid payments only", () => {
    expect(
      totalPaidCents([
        { status: "paid", cents: 4900 },
        { status: "paid", cents: 600 },
        { status: "failed", cents: 600 },
        { status: "submitted", cents: 4900 },
      ]),
    ).toBe(5500);
  });
});

function pro(product: string, days: number, at: number, status = "paid") {
  return pay(product, days, at, status);
}
