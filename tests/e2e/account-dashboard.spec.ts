import { expect, test } from "@playwright/test";
import { mockAccount } from "./account-mock";

/** "Plan and usage" dashboard (owner request 2026-12-09): a Pro, a free and an expired-Pro account (test data). */

test("Pro: plan card with days left, Today meters, tools, connections, activity and payments", async ({ page }) => {
  await mockAccount(page, "pro");
  await page.goto("/en/account");
  const main = page.locator("#main");
  const plan = main.getByTestId("account-plan");
  await expect(plan).toContainText("Pro");
  await expect(plan).toContainText("Active until");
  await expect(main.getByTestId("account-days-left")).toContainText(/39\d days left/);
  await expect(plan).toContainText("Doesn't renew automatically");
  await expect(plan.getByRole("link", { name: "Add more time" })).toHaveAttribute("href", "/en/pro#buy");

  await expect(main.getByTestId("today-serverScans")).toContainText(/2\s*\/\s*50/);
  await expect(main.getByTestId("today-contractReads")).toContainText("No limit");
  await expect(main.getByTestId("account-credits")).toContainText("120");
  await expect(main.getByText(/Starts again in/)).toHaveCount(1);

  await expect(main.getByRole("link", { name: "Holder Snapshot" })).toHaveAttribute(
    "href",
    "/en/tools/holder-snapshot",
  );
  await expect(main.getByTestId("account-connections")).toContainText("Connected as @crypy_tester");

  // Recent activity: 10 rows, then "Show more"; the full date is on hover.
  const history = main.getByTestId("usage-history");
  await expect(history.locator("tbody tr")).toHaveCount(10);
  await expect(history.locator("time").first()).toHaveAttribute("title", /\d{4}/);
  await main.getByRole("button", { name: "Show 2 more" }).click();
  await expect(history.locator("tbody tr")).toHaveCount(12);

  await expect(main.getByTestId("payments-list")).toContainText("49 USDT");
  await expect(main.getByTestId("payments-total")).toContainText("$55.00");
  await expect(main.getByRole("button", { name: "Receipt" })).toHaveCount(2);
});

test("free: Free plan, Upgrade to Pro, 3 benefits, Pro-only tiles and locked tools", async ({ page }) => {
  await mockAccount(page, "free");
  await page.goto("/en/account");
  const main = page.locator("#main");
  const plan = main.getByTestId("account-plan");
  await expect(plan).toContainText("Free plan");
  await expect(plan.getByRole("link", { name: "Upgrade to Pro" })).toBeVisible();
  await expect(plan.getByRole("listitem")).toHaveCount(3);
  await expect(main.getByTestId("today-pastReads")).toContainText("Pro only");
  await expect(main.getByTestId("today-snapshots")).toContainText(/1\s*\/\s*1/);
  await expect(main.getByRole("link", { name: /Holder Snapshot.*Pro only/ })).toBeVisible();
  await expect(main.getByText("No payments yet.")).toBeVisible();
});

test("expired Pro: says when it ended and offers to renew", async ({ page }) => {
  await mockAccount(page, "expired");
  await page.goto("/en/account");
  const plan = page.getByTestId("account-plan");
  await expect(plan).toContainText("Ended");
  await expect(plan).toContainText(/Your Pro plan ended on/);
  await expect(plan.getByRole("link", { name: "Renew Pro" })).toBeVisible();
  await expect(page.getByTestId("account-days-left")).toHaveCount(0);
});
