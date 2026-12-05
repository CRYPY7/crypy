import { expect, test } from "@playwright/test";

/**
 * Free vs Pro limits (owner decision 2026-12-05) as a visitor sees them: free networks only, a token's key warnings,
 * the transaction summary without the full explanation, Pro-only exports and daily lookups. Live data. The daily
 * allowances themselves are unit-tested (tests/unit/plan-limits.test.ts): browser runs turn them off.
 */
const ETH_TOKEN_TX = "0xfe8a4c5234501ec188cc70010dd39c161efb36e4441c6155a210df3874c011c6";
const CAKE = "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82";
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

test("address page: a visitor's scan covers Ethereum and BNB Chain; other networks point to Pro", async ({ page }) => {
  await page.goto(`/en/address/${VITALIK}`);
  const main = page.locator("#main");
  await expect(main.getByText(/^Not read on the free plan: /)).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText(/^Not read on the free plan: /)).toContainText("Base");
  await expect(main.getByText("Scanned on Ethereum, BNB Chain")).toBeVisible();
});

test("token page: a visitor sees the key warnings and the way to the full report", async ({ page }) => {
  await page.goto(`/en/token/bsc/${CAKE}`);
  const main = page.locator("#main");
  await expect(main.getByText(/Your plan shows this token's key warnings/)).toBeVisible({ timeout: 60_000 });
  // Liquidity holders and top holders are locked: their title, a blurred placeholder of shapes only, and the way to Pro.
  const locked = main.getByTestId("pro-locked");
  await expect(locked).toHaveCount(2);
  await expect(main.getByRole("region", { name: "Who holds the liquidity" })).toHaveAttribute(
    "data-testid",
    "pro-locked",
  );
  await expect(main.getByRole("region", { name: "Top holders" })).toHaveAttribute("data-testid", "pro-locked");
  await expect(main.getByRole("button", { name: "Show top holders" })).toHaveCount(0);
  // The placeholder holds no text or figures at all.
  for (const ghost of await locked.locator("[aria-hidden=true].blur-sm").all())
    expect(await ghost.innerText()).toBe("");
  await expect(main.getByText(/^Safe$/)).toHaveCount(0);
});

test("transaction page: the summary for everyone, the full explanation and exports with Pro", async ({
  page,
  request,
}) => {
  await page.goto(`/en/tx/${ETH_TOKEN_TX}?chain=ethereum`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Sent 84\.740357 USDC/, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Cost" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Full explanation" })).toContainText(/Pro adds the full explanation/);
  await expect(page.getByTestId("tx-export-pro")).toHaveAttribute("href", "/en/pro");
  await expect(page.getByRole("radio", { name: "Advanced" })).toHaveCount(0);
  await expect(page.locator("#tx-advanced")).toHaveCount(0);
  const api = await request.get(`/api/v1/tx/${ETH_TOKEN_TX}?chain=ethereum&format=json`);
  expect(api.status()).toBe(403);
});
