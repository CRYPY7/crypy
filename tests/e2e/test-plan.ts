/**
 * Browser tests see pages as a visitor by default. Pro can't be bought in a test (payments are checked on-chain), so a
 * spec that covers Pro views adds `test.use(asPlan("pro"))`: the server honours the header only in test runs
 * (CRYPY_TEST_PLAN_HEADER, playwright.config.ts) and from the test address range (src/server/plans/access.ts).
 */
export function asPlan(tier: "visitor" | "free" | "pro") {
  return {
    extraHTTPHeaders: {
      "x-forwarded-for": `203.0.113.${Number(process.env.TEST_WORKER_INDEX ?? 0) + 1}`,
      "x-crypy-test-plan": tier,
    },
  };
}
