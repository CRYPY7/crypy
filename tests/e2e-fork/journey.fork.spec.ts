import type { Page } from "@playwright/test";
import { createToken } from "./create";
import { ensureConnected, expect, installWallet, test, walletCalls } from "./wallet";

/**
 * The owner's whole journey on the local BNB Chain fork, in order, one step per test:
 * create a token with taxes → mark the pool → add liquidity (token + BNB) → open trading → lock the LP tokens →
 * remove part of the liquidity. After each step the result page's ticks are checked, as a creator would see them.
 */
test.describe.configure({ mode: "serial" });

let resultUrl = "";
let token = "";
let pool = "";

function step(page: Page, title: string) {
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title }) });
}

test.beforeEach(async ({ page }) => {
  await installWallet(page);
});

test("1. creates a token with taxes", async ({ page }) => {
  const main = await createToken(page, { name: "Journey Coin", symbol: "JRNY", tax: true });
  resultUrl = new URL(page.url()).pathname;
  const tokenLink = main.getByRole("link", { name: "Open the token page" });
  await expect(main.getByText("Journey Coin").first()).toBeVisible();
  // The token address is on the page; take it from the "Add liquidity" or token links.
  const href = (await tokenLink.getAttribute("href").catch(() => null)) ?? "";
  token = /0x[0-9a-fA-F]{40}/.exec(href)?.[0] ?? "";
  if (!token) token = /0x[0-9a-fA-F]{40}/.exec(await main.innerText())?.[0] ?? "";
  expect(token).toMatch(/^0x[0-9a-fA-F]{40}$/);
  await page.screenshot({ path: "test-results/journey-1-created.png", fullPage: true });
});

test("2. marks the trading pool from the result page", async ({ page }) => {
  await page.goto(resultUrl);
  const main = page.getByRole("main");
  await ensureConnected(page);
  await main.getByRole("button", { name: "Mark pool" }).click();
  await expect(main.getByText("Pool marked")).toBeVisible({ timeout: 60_000 });
  expect(await walletCalls(page)).toContain("eth_sendTransaction");
});

test("3. adds liquidity (token + BNB) on PancakeSwap v2", async ({ page }) => {
  await page.goto(`/en/tools/add-liquidity?chain=bsc&token=${token}`);
  const panel = page.getByTestId("add-liquidity");
  await ensureConnected(page);
  await expect(panel.getByTestId("liquidity-pool")).toBeVisible({ timeout: 60_000 });
  await panel.getByLabel("JRNY to add").fill("100000");
  await panel.getByLabel("BNB to add").fill("1");
  await expect(panel.getByTestId("liquidity-preview")).toBeVisible();
  await panel.getByTestId("liquidity-add").click();
  const done = page.getByTestId("liquidity-added");
  await expect(done).toBeVisible({ timeout: 120_000 });
  const lock = done.getByRole("link", { name: "Lock this liquidity" });
  pool = /token=(0x[0-9a-fA-F]{40})/.exec((await lock.getAttribute("href")) ?? "")?.[1] ?? "";
  expect(pool).toMatch(/^0x[0-9a-fA-F]{40}$/);
  await page.screenshot({ path: "test-results/journey-3-liquidity.png", fullPage: true });

  // The result page ticks "Add liquidity" by itself, read from the chain.
  await page.goto(resultUrl);
  await expect(step(page, "Add liquidity")).toContainText("Done", { timeout: 60_000 });
});

test("4. opens trading", async ({ page }) => {
  await page.goto(resultUrl);
  const main = page.getByRole("main");
  await ensureConnected(page);
  await expect(main.getByRole("button", { name: "Open trading", exact: true })).toBeEnabled();
  await main.getByRole("button", { name: "Open trading", exact: true }).click();
  await expect(main.getByText("Trading is open").first()).toBeVisible({ timeout: 60_000 });
});

test("5. locks half of the LP tokens", async ({ page }) => {
  await page.goto(`/en/token-lock/new?chain=bsc&token=${pool}`);
  const main = page.locator("#main");
  await ensureConnected(page);
  const amount = main.getByLabel("Amount to lock");
  await main.getByRole("button", { name: "Max" }).first().click();
  const max = Number((await amount.inputValue()).replace(/,/g, ""));
  expect(max).toBeGreaterThan(0);
  await amount.fill(String(Math.floor(max / 2)));
  await main.getByRole("button", { name: "All at once" }).click();
  await main.getByRole("button", { name: "1 year" }).click();
  await main.getByTestId("tl-lock").click();
  await page.waitForURL(/\/en\/token-lock\/bsc\/\d+/, { timeout: 120_000 });
  await page.screenshot({ path: "test-results/journey-5-locked.png", fullPage: true });
  await page.goto(resultUrl);
  await expect(step(page, "Lock the liquidity")).toContainText("Done", { timeout: 60_000 });
});

test("6. removes part of the liquidity that isn't locked", async ({ page }) => {
  await page.goto(`/en/tools/add-liquidity?tab=remove&chain=bsc&token=${token}`);
  const panel = page.getByTestId("remove-liquidity");
  await ensureConnected(page);
  await expect(panel.getByTestId("remove-position")).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/in your CRYPY lock/)).toBeVisible();
  const amount = panel.getByRole("textbox", { name: /LP tokens to remove/ });
  await amount.fill("1");
  await expect(panel.getByTestId("remove-preview")).toBeVisible();
  await panel.getByTestId("liquidity-remove").click();
  await expect(page.getByTestId("liquidity-removed")).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: "test-results/journey-6-removed.png", fullPage: true });
});
