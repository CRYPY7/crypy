import { expect, test } from "@playwright/test";

/**
 * Token Creator (revenue Phase B). The factories aren't deployed yet, so the tool stays "soon": the landing page shows
 * what it will cost and never offers a create link, and on the create page the Create button stays off.
 */

test("the landing page shows the fees and the never-list, but no create link while it isn't live", async ({ page }) => {
  await page.goto("/en/tools/token-creator");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Token Creator", level: 1 })).toBeVisible();
  await expect(main.getByText("This tool isn't live yet")).toBeVisible();
  await expect(main.getByText(/opens once its contracts are live and tested/)).toBeVisible();
  const fees = main.getByRole("table");
  const row = (name: string) => fees.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("BNB Chain")).toContainText(/0\.1 BNB\s*0\.15 BNB/);
  await expect(row("Ethereum")).toContainText(/0\.03 ETH\s*0\.05 ETH/);
  await expect(main.getByRole("heading", { name: "What a CRYPY token can never do" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Create a token" })).toHaveCount(0);
  await expect(main.getByText(/milestone/i)).toHaveCount(0);
});

test("the create page checks each step, previews the token and keeps Create off without a factory", async ({
  page,
}) => {
  await page.goto("/en/token-creator/new");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Create a token", level: 1 })).toBeVisible();
  // Step 1: nothing filled in yet.
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByText("Fill this in.").first()).toBeVisible();
  await main.getByLabel("Token name").fill("Sunrise Coin");
  await main.getByLabel("Symbol").fill("SU-N");
  await main.getByLabel("Starting supply").fill("1000000");
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByText("Use capital letters A–Z and numbers only.")).toBeVisible();
  await main.getByLabel("Symbol").fill("SUN");
  // The live preview follows the form.
  const preview = main.getByRole("complementary", { name: "Preview" });
  await expect(preview).toContainText("Sunrise Coin");
  await main.getByRole("button", { name: "Next" }).click();

  // Step 2: a token with taxes shows its rules in the preview.
  await expect(main.getByRole("heading", { name: /Step 2/ })).toBeVisible();
  await main.getByRole("radio", { name: /Token with taxes/ }).check();
  await main.getByLabel("Buy tax (%)").fill("12");
  await main.getByRole("button", { name: "Review", exact: true }).click();
  await expect(main.getByText("The buy tax can be at most 10%.")).toBeVisible();
  await main.getByLabel("Buy tax (%)").fill("0");
  await expect(preview).toContainText("This token can never");
  await expect(preview).toContainText("block anyone from selling");
  await main.getByRole("button", { name: "Review", exact: true }).click();

  // Step 3: no factory is deployed, so Create stays off and nothing asks the wallet.
  await expect(main.getByRole("heading", { name: /Step 3/ })).toBeVisible();
  await expect(main.getByText("Token creation isn't open on BNB Chain yet.").first()).toBeVisible();
  await expect(main.getByTestId("tc-create")).toBeDisabled();
});

test("My tokens asks for a wallet, and a result link says creation isn't open yet", async ({ page }) => {
  await page.goto("/en/token-creator/mine");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "My tokens", level: 1 })).toBeVisible();
  await expect(main.getByText("Connect your wallet to see the tokens it created.")).toBeVisible();
  await page.goto(`/en/token-creator/done/bsc/0x${"ab".repeat(32)}`);
  await expect(page.locator("#main").getByText("Token creation isn't open on BNB Chain yet.")).toBeVisible();
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toContain("noindex");
});
