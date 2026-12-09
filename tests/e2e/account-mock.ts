import type { Page } from "@playwright/test";
import { type Tier, limitsJson } from "../../src/lib/plans/plans";

/**
 * "Plan and usage" test data: the page's two APIs answered in the browser (page.route), so a Pro, a free and an
 * expired-Pro account can be shown without a payment (payments are checked on-chain). The numbers are test data only.
 */
export type AccountState = "pro" | "free" | "expired";

const DAY = 86_400_000;

export async function mockAccount(page: Page, state: AccountState, options: { events?: number } = {}) {
  const now = Date.now();
  const tier: Tier = state === "pro" ? "pro" : "free";
  const planUntil =
    state === "pro"
      ? new Date(now + 394 * DAY).toISOString()
      : state === "expired"
        ? new Date(now - 3 * DAY).toISOString()
        : null;
  await page.route("**/api/v1/plan", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          tier,
          signedIn: true,
          address: "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb",
          planUntil,
          scanCredits: state === "pro" ? 120 : 0,
          limits: limitsJson(tier),
          today: { serverScans: 2, resetsAt: new Date(now + 5 * 3_600_000).toISOString() },
        },
        meta: { sources: [] },
      },
    }),
  );
  const events = Array.from({ length: options.events ?? 12 }, (_, i) => ({
    kind: i % 4 === 3 ? "batch-revoke" : i % 4 === 2 ? "holder-snapshot" : "server-scan",
    wallets: 8 + i,
    chains: 8,
    freeUse: true,
    credits: i % 5 === 1 ? 12 : 0,
    at: new Date(now - (i * 7 + 3) * 3_600_000).toISOString(),
  }));
  const payment = (id: string, product: string, cents: number, amountRaw: string, days: number, ago: number) => ({
    id,
    product,
    chain: "bsc",
    coin: "usdt",
    to: "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb",
    payer: "0x1111111111111111111111111111111111111111",
    amountRaw,
    decimals: 18,
    cents,
    status: "paid",
    txHash: `0x${"ab".repeat(32)}`,
    createdAt: new Date(now - ago * DAY).toISOString(),
    paidAt: new Date(now - ago * DAY).toISOString(),
    creditedDays: days,
    creditedScans: null,
  });
  const payments =
    state === "free"
      ? []
      : [
          payment("p-year-0001", "pro-year", 4900, "49000000000000000000", 365, 1),
          payment("p-month-0002", "pro-month", 600, "6000000000000000000", 30, 2),
        ];
  await page.route("**/api/v1/usage", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          events,
          payments,
          today: {
            "server-scan": 2,
            "deep-checks": 7,
            contractReadsPerDay: 4,
            pastReadsPerDay: 1,
            writeTestsPerDay: 3,
            "holder-snapshot": 1,
            "approval-history": 0,
            "token-discovery": 0,
            siteChecksPerDay: 2,
            txPreviewsPerDay: 1,
            blockLookupsPerDay: 0,
          },
          connections: {
            telegram:
              state === "pro" ? { connected: true, username: "crypy_tester" } : { connected: false, username: null },
            browsers: state === "pro" ? 1 : 0,
            watchItems: state === "pro" ? 6 : 1,
            activeAlerts: state === "pro" ? 5 : 1,
          },
        },
        meta: { sources: [] },
      },
    }),
  );
}
