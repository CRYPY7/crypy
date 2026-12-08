import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/**
 * Full-history approval search (owner decision 2026-12-08): Pro only, decided on the server. Live data: vitalik.eth
 * on Ethereum. A visitor gets the usual checks and a note that Pro searches the full history; Pro gets a note saying
 * what the full-history search covered (complete, how far back, or that it couldn't run right now).
 */
const OWNER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const COVERAGE =
  /Full history searched on|the full-history search reached back to block|full-history search couldn't run/;

test("visitor: the usual checks, with a note that Pro searches the full history", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${OWNER}/approvals?chains=ethereum`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Approvals on this wallet" })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByTestId("full-history-pro")).toContainText(
    "Pro also searches the wallet's full approval history",
  );
  await expect(main.getByText(COVERAGE)).toHaveCount(0);
});

test.describe("Pro", () => {
  test.use(asPlan("pro"));

  test("Pro: the full-history search runs and the page says what it covered", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/en/address/${OWNER}/approvals?chains=ethereum`);
    const main = page.locator("#main");
    await expect(main.getByRole("heading", { name: "Approvals on this wallet" })).toBeVisible({ timeout: 60_000 });
    await expect(main.getByText(COVERAGE).first()).toBeVisible();
    await expect(main.getByTestId("full-history-pro")).toHaveCount(0);
  });
});
