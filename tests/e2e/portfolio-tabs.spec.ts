import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Task 6: the Portfolio's summary and tabs with fixed answers — Overview, Holdings (sortable, small and unpriced
 * collapsed, 24-hour column), History (newest week first, then older days), P&L, Activity; tabs keep their place in
 * the address (#holdings) and work with the keyboard; the safety card shows only with something to show.
 */
const MAIN = "0x00000000000000000000000000000000000000a1";
const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const DUST = "0x1111111111111111111111111111111111111111";
const NOPRICE = "0x2222222222222222222222222222222222222222";

const holding = (o: Record<string, unknown>) => ({ chain: "bsc", kind: "token", ...o });

async function fixedPortfolio(page: Page, history: { offset: number; count: number }[]) {
  await page.route("**/api/v1/address/*/portfolio*", (route) =>
    route.fulfill({
      json: route.request().url().includes("part=safety")
        ? {
            ok: true,
            data: { approvals: { attention: 0, chains: [], partial: false }, flagged: { tokens: [], skipped: 0 } },
            meta: { sources: [] },
          }
        : {
            ok: true,
            data: {
              overview: {
                chains: [
                  {
                    chain: "bsc",
                    coverage: "full",
                    visible: [
                      holding({
                        kind: "native",
                        symbol: "BNB",
                        name: "BNB",
                        amount: { raw: "1000000000000000000", decimals: 18 },
                        priceUsd: 600,
                        valueUsd: 600,
                      }),
                      holding({
                        address: CAKE,
                        symbol: "CAKE",
                        name: "PancakeSwap",
                        amount: { raw: "100000000000000000000", decimals: 18 },
                        priceUsd: 2,
                        valueUsd: 200,
                      }),
                      holding({
                        address: DUST,
                        symbol: "DUST",
                        name: "Dust",
                        amount: { raw: "5000000000000000000", decimals: 18 },
                        priceUsd: 0.01,
                        valueUsd: 0.05,
                      }),
                      holding({
                        address: NOPRICE,
                        symbol: "NOPE",
                        name: "No price",
                        amount: { raw: "7000000000000000000", decimals: 18 },
                      }),
                    ],
                    hidden: [],
                    unpricedCount: 1,
                    totalUsd: 800.05,
                  },
                ],
                unavailable: [],
                pricesAvailable: true,
              },
            },
            meta: { sources: [] },
          },
    }),
  );
  await page.route("**/api/v1/portfolio/changes", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { quotes: { native: { usd: 600, usd24h: 500 }, [CAKE]: { usd: 2, usd24h: 2.5 } } },
        meta: { sources: [] },
      },
    }),
  );
  // 30 days ending 2026-12-06: $500 a day, then a $1,000 deposit on 2026-12-01 (amounts moved, not prices).
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 7 + i)).toISOString().slice(0, 10));
  await page.route("**/api/v1/address/*/history", async (route) => {
    const body = route.request().postDataJSON() as { range: string; offset: number; count: number };
    history.push({ offset: body.offset, count: body.count });
    const part = days.slice(Math.max(0, days.length - body.offset - body.count), days.length - body.offset);
    await route.fulfill({
      json: {
        ok: true,
        data: {
          status: "ok",
          range: body.range,
          chain: "bsc",
          points: part.map((day) => ({
            day,
            usd: day >= "2026-12-01" ? 1500 : 500,
            unpriced: 0,
            flowUsd: day === "2026-12-01" ? 1000 : 0,
          })),
          parts: [{ token: "native", usd: 1500 }],
          partial: false,
          pending: false,
          totalDays: days.length,
          offset: body.offset,
        },
        meta: { sources: [] },
      },
    });
  });
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }], snapshot: null }),
      ),
    MAIN,
  );
}

test("Portfolio tabs: summary, holdings, history drawn newest first, keyboard and address", async ({ page }) => {
  const history: { offset: number; count: number }[] = [];
  await fixedPortfolio(page, history);
  await page.goto("/en/tools/portfolio#holdings");
  const main = page.locator("#main");
  await expect(main.getByTestId("portfolio-total")).toHaveText("$800.05", { timeout: 60_000 });
  // 24 hours: BNB $500 → $600 and CAKE $250 → $200: +$50 on $750.
  await expect(main.getByTestId("portfolio-24h")).toHaveText("+$50.00 (+6.7%) in 24 hours");

  // Opened at #holdings: that tab is selected; the safety card isn't shown with nothing to show.
  const tabs = main.getByRole("tab");
  await expect(tabs).toHaveText(["Overview", "Holdings", "History", "P&L", "Activity"]);
  await expect(main.getByRole("tab", { name: "Holdings" })).toHaveAttribute("aria-selected", "true");
  const rows = main.getByTestId("holding-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("BNB");
  await expect(rows.nth(0)).toContainText("+20%");
  await expect(rows.nth(1)).toContainText("-20%");
  await main.getByRole("button", { name: "24h" }).click();
  await expect(main.getByRole("columnheader", { name: "24h" })).toHaveAttribute("aria-sort", "descending");
  await main.getByRole("button", { name: "24h" }).click();
  await expect(rows.nth(0)).toContainText("CAKE");
  // Under $1 and unpriced: collapsed into one line.
  await expect(main.getByTestId("holding-small")).toHaveCount(0);
  await main.getByTestId("holdings-small").click();
  await expect(main.getByTestId("holding-small")).toHaveCount(2);

  // Keyboard: arrows move between tabs and keep the place in the address.
  await main.getByRole("tab", { name: "Holdings" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(main.getByRole("tab", { name: "History" })).toBeFocused();
  await expect(main.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#history$/);

  // History is read only on a click; the newest week first, then older parts.
  expect(history).toEqual([]);
  const section = main.getByTestId("portfolio-history");
  await section.getByRole("button", { name: "7 days" }).click();
  await expect(section.getByTestId("history-last")).toHaveText("$1,500.00");
  await expect(section.getByTestId("history-flows")).toContainText("Deposit");
  await expect(section.getByTestId("history-chart")).toBeVisible();
  expect(history[0]).toEqual({ offset: 0, count: 7 });

  // Overview: no safety card when nothing was found, only a status line.
  await main.getByRole("tab", { name: "Overview" }).click();
  await expect(main.getByText("Safety checks: nothing flagged in the checks that ran.")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Safety" })).toHaveCount(0);
  // Backup and sync are in the "…" menu.
  await expect(main.getByTestId("portfolio-backup")).toBeHidden();
  await main.getByTestId("portfolio-more").click();
  await expect(main.getByTestId("portfolio-backup")).toBeVisible();

  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
});

test("Portfolio history for Pro: 30 days read as a week, then older parts; the chart has a tooltip", async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({ "x-crypy-test-plan": "pro" });
  const history: { offset: number; count: number }[] = [];
  await fixedPortfolio(page, history);
  await page.goto("/en/tools/portfolio#history");
  const section = page.locator("#main").getByTestId("portfolio-history");
  await section.getByRole("button", { name: "30 days" }).click({ timeout: 60_000 });
  await expect(section.getByTestId("history-last")).toHaveText("$1,500.00");
  await expect.poll(() => history.length).toBe(3);
  expect(history).toEqual([
    { offset: 0, count: 7 },
    { offset: 7, count: 14 },
    { offset: 21, count: 9 },
  ]);
  await expect(section.getByTestId("history-change")).toHaveText("+$1,000.00 (+200%)");
  await expect(section.getByTestId("history-moved")).toContainText("+$1,000.00 was moved in or out");
  // Keyboard: the chart reads each day.
  await section.getByRole("img").focus();
  await page.keyboard.press("End");
  await expect(section.getByTestId("history-tooltip")).toContainText("$1,500.00");
  await page.keyboard.press("Home");
  await expect(section.getByTestId("history-tooltip")).toContainText("$500.00");
});
