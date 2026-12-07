import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/** F-235: the address page's balances download as CSV for Pro; free plans see a locked button linking to Pro. */
const WALLET = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

test("visitors see the balances CSV as a Pro button", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${WALLET}?chains=ethereum`);
  await expect(page.getByTestId("holdings-csv-pro")).toHaveAttribute("href", "/en/pro", { timeout: 60_000 });
  await expect(page.getByTestId("holdings-csv")).toHaveCount(0);
});

test.describe("Pro", () => {
  test.use(asPlan("pro"));

  test("Pro downloads the balances shown as CSV", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/en/address/${WALLET}?chains=ethereum`);
    const button = page.getByTestId("holdings-csv");
    await expect(button).toBeEnabled({ timeout: 60_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    expect(download.suggestedFilename()).toBe("crypy-balances-0xd8dA6B.csv");
    const text = await readFile((await download.path())!, "utf8");
    const lines = text.replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toBe("address,chain,asset,name,contract,amount,price_usd,value_usd,likely_spam");
    expect(lines.some((l) => l.startsWith(`${WALLET.toLowerCase()},ethereum,ETH,`))).toBe(true);
  });
});
