import { expect, test } from "@playwright/test";

/** X-06: the vesting calculator works in the browser; nothing typed leaves the page. */
test("vesting calculator: cliff, monthly steps, a date check and the lock link", async ({ page }) => {
  await page.goto("/en/tools/vesting-calculator", { waitUntil: "networkidle" });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (!new URL(request.url()).pathname.startsWith("/_next/static/")) requests.push(request.url());
  });
  const main = page.getByRole("main");
  await expect(main.getByText("Type the number of tokens to see the schedule.")).toBeVisible();

  await main.getByLabel("Start date").fill("2027-01-31");
  await main.getByRole("textbox", { name: "Total length" }).fill("12");
  await main.getByRole("textbox", { name: "Cliff (optional)" }).fill("3");
  await main.getByRole("textbox", { name: "Unlocked at the start (optional)" }).fill("10");
  await main.getByRole("textbox", { name: "Tokens in the schedule" }).fill("1200");

  const table = main.getByTestId("vesting-table");
  await expect(table.getByRole("row")).toHaveCount(14);
  await expect(table.getByRole("row").nth(5)).toContainText("240");
  await expect(main.getByText("Apr 30, 2027").first()).toBeVisible();

  await main.getByLabel("Date to check").fill("2027-05-31");
  await expect(main.getByTestId("vesting-on-date")).toContainText("240 unlocked (20.00% of the total)");

  await main.getByRole("textbox", { name: "Cliff (optional)" }).fill("13");
  await expect(main.getByText("From 0 up to the total length.")).toBeVisible();

  await expect(main.getByRole("link", { name: "About Token Lock" })).toHaveAttribute("href", "/en/tools/token-lock");
  expect(requests).toEqual([]);
});
