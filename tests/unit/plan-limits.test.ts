import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { FREE_CHAINS, LIMITS, planChains } from "@/lib/plans/plans";
import { toggleWatched } from "@/lib/token-watch/list";

process.env.PGLITE_DIR = "memory";
const { resetDb } = await import("@/server/db/client");
const { accessFor, withTestPlan } = await import("@/server/plans/access");
const { takeDeepCheck } = await import("@/server/plans/page");
const { takeDailyLookup } = await import("@/server/plans/daily");

/** Visitors had one extra network before 2026-12-11; the code for it stays. */
const ONE = { ...LIMITS.visitor, extraChains: 1 };
const ALL = ["ethereum", "bsc", "base", "polygon", "arbitrum", "optimism", "avalanche", "linea"];

describe("networks per plan (owner decision 2026-12-11)", () => {
  it("free plans read Ethereum and BNB Chain; every plan reads all (a one-network plan still works)", () => {
    expect(FREE_CHAINS).toEqual(["ethereum", "bsc"]);
    expect(planChains(LIMITS.visitor, ALL)).toEqual(ALL);
    expect(planChains(ONE, ALL)).toEqual(["ethereum", "bsc"]);
    expect(planChains(ONE, ALL, ["base", "polygon"])).toEqual(["ethereum", "bsc", "base"]);
    expect(planChains(LIMITS.free, ALL)).toEqual(ALL);
    expect(planChains(LIMITS.pro, ALL)).toEqual(ALL);
  });

  it("never adds a network the tool can't read", () => {
    expect(planChains(ONE, ["ethereum", "bsc", "base"], ["polygon"])).toEqual(["ethereum", "bsc"]);
    expect(planChains(ONE, ["bsc"])).toEqual(["bsc"]);
  });
});

describe("token watchlist size", () => {
  it("stops at the plan's limit", () => {
    let list = toggleWatched([], { chain: "bsc", address: `0x${"1".padStart(40, "0")}`, symbol: "A" }, 1, 2).list;
    list = toggleWatched(list, { chain: "bsc", address: `0x${"2".padStart(40, "0")}`, symbol: "B" }, 2, 2).list;
    const third = toggleWatched(list, { chain: "bsc", address: `0x${"3".padStart(40, "0")}`, symbol: "C" }, 3, 2);
    expect(third.full).toBe(true);
    expect(third.list).toHaveLength(2);
  });
});

describe("daily deep checks", () => {
  afterAll(() => resetDb());

  it("counts each page once a day and refuses a new one after the allowance", async () => {
    const access = await accessFor(null, "198.51.100.7");
    const perDay = LIMITS.visitor.deepChecksPerDay;
    for (let i = 0; i < perDay; i++) expect((await takeDeepCheck(access, `address:0x${i}`)).ok).toBe(true);
    // The same page again (a reload, another tab) is free.
    expect((await takeDeepCheck(access, "address:0x0")).ok).toBe(true);
    expect((await takeDeepCheck(access, "ADDRESS:0X0")).ok).toBe(true);
    const refused = await takeDeepCheck(access, "token:bsc:0xnew");
    expect(refused).toMatchObject({ ok: false, perDay, tier: "visitor" });
    if (!refused.ok) expect(refused.hours).toBeGreaterThanOrEqual(1);
    // A refused page wasn't marked as seen: it is refused again, not let through.
    expect((await takeDeepCheck(access, "token:bsc:0xnew")).ok).toBe(false);
    // Another visitor has their own allowance.
    expect((await takeDeepCheck(await accessFor(null, "198.51.100.8"), "token:bsc:0xnew")).ok).toBe(true);
  });

  it("can be turned off for browser test runs only", async () => {
    const access = await accessFor(null, "198.51.100.7");
    process.env.CRYPY_TEST_NO_DAILY_CAPS = "1";
    try {
      expect((await takeDeepCheck(access, "token:bsc:0xother")).ok).toBe(true);
    } finally {
      delete process.env.CRYPY_TEST_NO_DAILY_CAPS;
    }
  });
});

describe("daily lookups", () => {
  const request = (ip: string) =>
    new NextRequest("https://crypy.org/api/v1/site-check?host=example.com", { headers: { "x-real-ip": ip } });

  it("gives a visitor the plan's site checks a day, then refuses", async () => {
    for (let i = 0; i < LIMITS.visitor.siteChecksPerDay; i++)
      expect(await takeDailyLookup(request("198.51.100.20"), "siteChecksPerDay")).toBe(true);
    expect(await takeDailyLookup(request("198.51.100.20"), "siteChecksPerDay")).toBe(false);
    // Each lookup has its own allowance.
    expect(await takeDailyLookup(request("198.51.100.20"), "contractReadsPerDay")).toBe(true);
    expect(await takeDailyLookup(request("198.51.100.21"), "siteChecksPerDay")).toBe(true);
  });
});

describe("test-only plan header", () => {
  const headers = (ip: string) => new Headers({ "x-real-ip": ip, "x-crypy-test-plan": "pro" });

  it("is ignored unless test runs turn it on, and only from the test address range", async () => {
    const visitor = await accessFor(null, "203.0.113.1");
    expect(withTestPlan(visitor, headers("203.0.113.1")).tier).toBe("visitor");
    process.env.CRYPY_TEST_PLAN_HEADER = "1";
    try {
      expect(withTestPlan(visitor, headers("198.51.100.1")).tier).toBe("visitor");
      expect(withTestPlan(visitor, headers("203.0.113.1"))).toMatchObject({ tier: "pro", limits: LIMITS.pro });
      expect(
        withTestPlan(visitor, new Headers({ "x-real-ip": "203.0.113.1", "x-crypy-test-plan": "admin" })).tier,
      ).toBe("visitor");
    } finally {
      delete process.env.CRYPY_TEST_PLAN_HEADER;
    }
  });
});
