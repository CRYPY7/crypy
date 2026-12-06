import { expect, test } from "@playwright/test";

/**
 * Overnight pass (2026-12-06): the Token Creator and Lock pages and the 8 main tools at 390 px wide, the most common
 * phone width: nothing may make the page scroll sideways. (Target sizes are checked by axe's WCAG 2.2 "target-size"
 * rule in a11y.spec.ts on the same pages, which knows the spacing and inline-link exceptions.)
 */
const PAGES = [
  "/en/tools/balance-scanner",
  "/en/tools/address-analyzer",
  "/en/tools/approval-checker",
  "/en/tools/token-security",
  "/en/tools/tx-checker",
  "/en/tools/gas-tracker",
  "/en/tools/portfolio",
  "/en/tools/watchlist",
  "/en/tools/token-creator",
  "/en/token-creator/new",
  "/en/token-creator/mine",
  "/en/token-creator/guide",
  "/en/tools/token-lock",
  "/en/token-lock/new",
  "/en/token-lock/mine",
];

test.use({ viewport: { width: 390, height: 844 } });

for (const path of PAGES) {
  test(`390 px: no sideways scroll: ${path}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "the viewport is set here; one run is enough");
    await page.goto(path, { waitUntil: "load" });
    await page.locator("h1").first().waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `page is ${overflow}px wider than the screen`).toBeLessThanOrEqual(0);
  });
}
