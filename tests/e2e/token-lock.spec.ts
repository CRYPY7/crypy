import { expect, test } from "@playwright/test";

/**
 * Token and LP Lock (revenue Phase B). The lock contract isn't deployed yet, so the tool stays "soon": the landing page
 * shows what it costs and what every lock guarantees and never offers a lock link; on the lock form the Lock button
 * stays off, and a lock page says the contract isn't live.
 */

test("the landing page shows the fee and the guarantees, but no lock link while it isn't live", async ({ page }) => {
  await page.goto("/en/tools/token-lock");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Token and LP Lock", level: 1 })).toBeVisible();
  await expect(main.getByText("This tool isn't live yet")).toBeVisible();
  const fees = main.getByRole("table");
  const row = (name: string) => fees.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("BNB Chain")).toContainText("0.05 BNB");
  await expect(row("Ethereum")).toContainText("0.015 ETH");
  await expect(main.getByRole("heading", { name: "What every lock guarantees" })).toBeVisible();
  await expect(main.getByText("Non-custodial")).toBeVisible();
  // No audit report is configured, so the page never claims an audit.
  await expect(main.getByText("Audited contract")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Lock tokens" })).toHaveCount(0);
});

test("the lock form checks its fields, draws the schedule and keeps Lock off without a contract", async ({ page }) => {
  await page.goto("/en/token-lock/new");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Lock tokens or liquidity", level: 1 })).toBeVisible();
  await expect(main.getByText("Audited contract")).toHaveCount(0);
  for (const n of ["Token", "Amount", "Unlock schedule", "Withdrawal wallet"])
    await expect(main.getByRole("heading", { name: n, level: 2 })).toBeVisible();

  // The picker: without a wallet it starts on "Paste"; the other tabs ask for a wallet.
  const picker = main.getByRole("group", { name: "Choose the token to lock" });
  for (const tab of ["My CRYPY tokens", "LP tokens", "My wallet", "Paste"])
    await expect(picker.getByRole("button", { name: tab })).toBeVisible();
  await picker.getByRole("button", { name: "My CRYPY tokens" }).click();
  await expect(main.getByText("Connect your wallet to see the tokens you can lock")).toBeVisible();
  await picker.getByRole("button", { name: "Paste" }).click();

  // "Load example" fills the schedule only, never a token or an amount.
  await main.getByRole("button", { name: "Load example" }).click();
  await expect(main.getByText(/Example schedule filled in/)).toBeVisible();
  await expect(main.getByLabel("Token or LP token address")).toHaveValue("");
  await expect(main.getByLabel("Amount to lock")).toHaveValue("");
  await main.getByRole("button", { name: "All at once" }).click();
  await main.getByRole("button", { name: "1 year" }).click();
  await expect(main.getByRole("button", { name: "1 year" })).toHaveAttribute("aria-pressed", "true");

  await main.getByLabel("Token or LP token address").fill("0x1234");
  await main.getByLabel("Token or LP token address").blur();
  await expect(main.getByText("Enter a valid contract address (0x followed by 40 characters).")).toBeVisible();
  await main.getByLabel("Amount to lock").fill("abc");
  await expect(main.getByText("Enter a plain number, with no more decimals than the token has.")).toBeVisible();
  await main.getByLabel("Amount to lock").fill("1000");

  // A time lock: one date, then everything unlocks at once.
  await main.getByLabel("Unlock date").fill("2020-01-01");
  await expect(main.getByText("The date must be in the future.")).toBeVisible();
  await main.getByLabel("Unlock date").fill("2099-01-01");
  await expect(main.getByText(/then everything unlocks at once/)).toBeVisible();
  await expect(main.getByRole("img", { name: "Unlock schedule chart" })).toBeVisible();

  // Gradual: start and full-unlock dates, and full unlock must come after the start.
  await main.getByRole("button", { name: "Gradual (vesting)" }).click();
  await main.getByLabel("Starts unlocking").fill("2098-01-01");
  await main.getByLabel("Fully unlocked").fill("2097-01-01");
  await expect(main.getByText("Full unlock must be after the unlock start.")).toBeVisible();
  await main.getByLabel("Fully unlocked").fill("2099-01-01");
  await expect(main.getByText("Full unlock must be after the unlock start.")).toHaveCount(0);
  await expect(
    main.getByRole("link", { name: "Work out the monthly amounts with the vesting calculator" }),
  ).toHaveAttribute("href", "/en/tools/vesting-calculator");

  await main.getByLabel("Wallet that can withdraw").fill("me");
  await main.getByLabel("Wallet that can withdraw").blur();
  await expect(main.getByText("Enter a valid wallet address (0x followed by 40 characters).")).toBeVisible();

  // The summary shows the two wallet steps; with no lock contract the Lock button stays off.
  const summary = main.getByRole("complementary", { name: "Lock summary" });
  await expect(summary.getByText("Confirm the lock and pay the fee")).toBeVisible();
  await expect(summary.getByText(/never unlimited/)).toBeVisible();
  await expect(summary.getByText("The lock contract isn't live on BNB Chain yet", { exact: false })).toBeVisible();
  await expect(main.getByTestId("tl-lock")).toBeDisabled();
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toContain("noindex");
});

test("My locks asks for a wallet, and a lock page says the contract isn't live yet", async ({ page }) => {
  await page.goto("/en/token-lock/mine");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "My locks", level: 1 })).toBeVisible();
  await expect(main.getByText("Connect your wallet to see its locks.")).toBeVisible();
  await page.goto("/en/token-lock/bsc/42");
  await expect(page.locator("#main").getByText("The lock contract isn't live on BNB Chain yet.")).toBeVisible();
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toContain("noindex");
});
