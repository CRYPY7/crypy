import { expect, test } from "@playwright/test";

/**
 * Tron step 1 with live chain data. Part B: a Tron address opens its own page with TRX, staking and resources, and
 * TRC-20 balances (USDT first); a never-activated address and a typo get their own notes.
 */
const EXCHANGE = "TV6MuMXfmLbBqPZvBHdwFsDnQeVfnmiuSi";
const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

test("a Tron address page: TRX, USDT and resources", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${EXCHANGE}`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Address", level: 1 })).toBeVisible({ timeout: 60_000 });
  const tron = main.getByTestId("tron-address");
  await expect(tron).toBeVisible();
  await expect(main.getByRole("heading", { name: "Tron", level: 2 })).toBeVisible();
  await expect(main.getByText(EXCHANGE).first()).toBeVisible();
  await expect(main.getByRole("link", { name: "View on Tronscan" })).toHaveAttribute(
    "href",
    `https://tronscan.org/#/address/${EXCHANGE}`,
  );
  // TRX first, then USDT (a link to its token page). Prices come from SunSwap v2: TRX has a dollar value.
  await expect(main.locator("tbody tr").first()).toContainText("TRX");
  await expect(main.locator("tbody tr").first()).toContainText("$");
  await expect(main).toContainText("Value on Tron");
  await expect(main.getByRole("link", { name: "USDT", exact: true }).first()).toHaveAttribute(
    "href",
    `/en/token/tron/${USDT}`,
  );
  const resources = main.getByTestId("tron-resources");
  await expect(resources.getByRole("heading", { name: "Staking and resources" })).toBeVisible();
  await expect(resources).toContainText("Energy");
  await expect(resources).toContainText("Bandwidth");
  await expect(main).toContainText("Read directly from the Tron blockchain.");
  await expect(main).not.toContainText(/\bsafe\b/i);
});

test("a never-activated Tron address and a typo", async ({ page }) => {
  test.setTimeout(90_000);
  // 20 bytes of 0x13, written the Tron way: no one has ever sent anything there.
  await page.goto("/en/address/TBi4h2LqAyYhXDr3Pmz8BsB9osCg8BWQ7t");
  await expect(page.locator("#main")).toContainText("Tron hasn't activated this address yet", { timeout: 60_000 });
  await expect(page.getByTestId("tron-resources")).toHaveCount(0);

  await page.goto(`/en/address/${EXCHANGE.slice(0, -1)}j`);
  await expect(page.locator("#main")).toContainText("This Tron address has a typo");
});

test("the Tron address page in Russian", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/ru/address/${EXCHANGE}`);
  await expect(page.getByTestId("tron-resources").getByRole("heading", { name: "Стейкинг и ресурсы" })).toBeVisible({
    timeout: 60_000,
  });
});
