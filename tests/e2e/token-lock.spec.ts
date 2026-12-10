import { expect, test } from "@playwright/test";

/**
 * Token and LP Lock (revenue Phase B): live on BNB Chain since 2026-12-08, with the public test networks still open
 * (BNB Chain Testnet and Sepolia). Ethereum shows "Coming soon" until its lock contract is deployed.
 */

test("the landing page is live, with the fee, the guarantees and the lock link", async ({ page }) => {
  await page.goto("/en/tools/token-lock");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Token and LP Lock", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Open on test networks" })).toHaveCount(0);
  await expect(main.getByText("This tool isn't live yet")).toHaveCount(0);
  const fees = main.getByRole("table");
  const row = (name: string) => fees.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("BNB Chain")).toContainText("0.05 BNB");
  await expect(row("BNB Chain")).not.toContainText("Coming soon");
  // Ethereum has no lock contract yet: its approved fee stays on show, tagged "Coming soon".
  await expect(row("Ethereum")).toContainText("0.015 ETH");
  await expect(main.getByTestId("fee-ethereum")).toContainText("Coming soon");
  // Search engines see the fee only where the lock is deployed.
  const data = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
  expect(data).toMatch(/"price":"0\.05","priceCurrency":"BNB"/);
  expect(data).not.toContain('"priceCurrency":"ETH"');
  await expect(main.getByRole("heading", { name: "What every lock guarantees" })).toBeVisible();
  await expect(main.getByText("Non-custodial")).toBeVisible();
  // No audit report is configured, so the page never claims an audit.
  await expect(main.getByText("Audited contract")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Lock tokens" }).first()).toBeVisible();
});

test("the lock form starts on BNB Chain, checks its fields and draws the schedule", async ({ page }) => {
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

  // BNB Chain is live and picked first; Ethereum is coming; the test networks stay open with their note.
  const networks = main.getByRole("group", { name: /Network/ });
  await expect(networks.getByRole("radio", { name: /^BNB Chain$/ })).toBeChecked();
  await expect(networks.getByRole("radio", { name: /^Ethereum Coming soon$/ })).toBeDisabled();
  await expect(networks.getByRole("radio", { name: /^BNB Chain Testnet$/ })).toBeEnabled();
  // The "test coins have no value" note shows only while a test network is picked.
  const testnetNote = main.getByRole("note").filter({ hasText: "Coins and tokens on a test network have no value." });
  await expect(testnetNote).toHaveCount(0);
  await networks.getByRole("radio", { name: /^BNB Chain Testnet$/ }).check();
  await expect(testnetNote).toBeVisible();
  await networks.getByRole("radio", { name: /^BNB Chain$/ }).check();
  await expect(testnetNote).toHaveCount(0);
  // The summary shows the two wallet steps; nothing is sent without a wallet and a valid form.
  const summary = main.getByRole("complementary", { name: "Lock summary" });
  await expect(summary.getByText("Confirm the lock and pay the fee")).toBeVisible();
  await expect(summary.getByText(/never unlimited/)).toBeVisible();
  // No wallet yet: the summary offers to connect one instead of a Lock button.
  await expect(main.getByTestId("tl-lock")).toHaveCount(0);
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  expect(robots).toContain("noindex");
});

test("My locks asks for a wallet, and a lock page for a lock that doesn't exist says so", async ({ page }) => {
  await page.goto("/en/token-lock/mine");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "My locks", level: 1 })).toBeVisible();
  await expect(main.getByText("Connect your wallet to see its locks.")).toBeVisible();
  // The lock id is far beyond any lock made so far on BNB Chain.
  await page.goto("/en/token-lock/bsc/999999999");
  await expect(page.locator("#main").getByText("There is no lock #999999999 on BNB Chain.")).toBeVisible();
  await expect(page.locator("#main").getByText("The lock contract isn't live on BNB Chain yet.")).toHaveCount(0);
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  expect(robots).toContain("noindex");
});
