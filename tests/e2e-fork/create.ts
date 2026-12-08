import type { Page } from "@playwright/test";
import { expect, pickTestWallet } from "./wallet";

/** Fills the create page and creates a token with the test wallet; returns the result page's main element. */
export async function createToken(page: Page, token: { name: string; symbol: string; tax?: boolean }) {
  await page.goto("/en/token-creator/new");
  const main = page.getByRole("main");
  await expect(main.getByRole("radio", { name: /^BNB Chain$/ })).toBeChecked();
  await main.getByLabel("Token name", { exact: true }).fill(token.name);
  await main.getByLabel("Symbol", { exact: true }).fill(token.symbol);
  await main.getByLabel("Starting supply", { exact: true }).fill("1000000");
  await main.getByRole("button", { name: "Next: Features" }).click();
  await expect(main.getByRole("heading", { name: /Step 2/ })).toBeVisible();
  if (token.tax) await main.getByRole("radio", { name: /Token with taxes/ }).check();
  await main.getByRole("button", { name: "Next: Review" }).click();
  await expect(main.getByRole("heading", { name: /Step 3/ })).toBeVisible();
  const connect = main.getByRole("button", { name: "Connect wallet" });
  if (await connect.isVisible()) {
    await connect.click();
    await pickTestWallet(page);
  }
  await expect(main.getByText("Test passed. Your token's address will be")).toBeVisible({ timeout: 90_000 });
  await main.getByRole("checkbox", { name: /I understand/ }).check();
  await main.getByRole("button", { name: "Create token" }).click();
  await page.waitForURL(/\/en\/token-creator\/done\/bsc\/0x[0-9a-f]{64}/i, { timeout: 120_000 });
  return main;
}
