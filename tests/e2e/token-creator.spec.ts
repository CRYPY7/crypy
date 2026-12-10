import { expect, test } from "@playwright/test";

/**
 * Token Creator (revenue Phase B): live on BNB Chain since 2026-12-08, with the public test networks still open
 * (BNB Chain Testnet and Sepolia). Ethereum shows "Coming soon" until its factories are deployed.
 */

test("the landing page is live, with the fees, the never-list and the create link", async ({ page }) => {
  await page.goto("/en/tools/token-creator");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Token Creator", level: 1 })).toBeVisible();
  // Live on a main network: no test-network-only section and no "not live" note.
  await expect(main.getByRole("heading", { name: "Open on test networks" })).toHaveCount(0);
  await expect(main.getByText("This tool isn't live yet")).toHaveCount(0);
  const fees = main.getByRole("table");
  const row = (name: string) => fees.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("BNB Chain")).toContainText(/0\.1 BNB\s*0\.15 BNB/);
  await expect(row("BNB Chain")).not.toContainText("Coming soon");
  // Ethereum has no factories yet: its approved fees stay on show, tagged "Coming soon".
  await expect(row("Ethereum")).toContainText(/0\.03 ETH\s*0\.05 ETH/);
  await expect(main.getByTestId("fee-ethereum")).toContainText("Coming soon");
  await expect(main.getByRole("heading", { name: "What a CRYPY token can never do" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Create a token", exact: true })).toHaveAttribute(
    "href",
    "/en/token-creator/new",
  );
  await expect(main.getByText(/milestone/i)).toHaveCount(0);
});

test("the create page starts on BNB Chain, shows Ethereum as coming, and checks each step", async ({ page }) => {
  await page.goto("/en/token-creator/new");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Create your token", level: 1 })).toBeVisible();
  // BNB Chain is live and picked first; Ethereum is "Coming soon" and not pickable; the test networks stay open.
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
  // "Tested and reviewed" gives the current contract test count.
  await expect(main.getByText("196 contract tests, all passing")).toBeVisible();
  // The trust strip and the transparency section state only checkable facts: no audit claim without a report.
  await expect(main.getByRole("list", { name: "Why you can trust this tool" })).toContainText("Built on OpenZeppelin");
  await expect(main.getByText("Independently audited")).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Security and transparency", level: 2 })).toBeVisible();
  // "Load example" only fills the form.
  await main.getByRole("button", { name: "Load example" }).click();
  await expect(main.getByLabel("Token name", { exact: true })).toHaveValue("Sunrise Coin");
  await expect(main.getByText("1 million tokens")).toBeVisible();
  // The "?" explains a field in more words.
  await main.getByRole("button", { name: "More about: Symbol" }).click();
  await expect(main.getByText(/Wallets and exchanges show the symbol/)).toBeVisible();
  // A fresh form for the step checks below.
  await page.reload();
  await expect(main.getByLabel("Token name", { exact: true })).toHaveValue("");
  // Step 1: nothing filled in yet.
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByText("Fill this in.").first()).toBeVisible();
  await main.getByLabel("Token name", { exact: true }).fill("Sunrise Coin");
  await main.getByLabel("Symbol", { exact: true }).fill("SU-N");
  await main.getByLabel("Starting supply", { exact: true }).fill("1000000");
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByText("Use capital letters A–Z and numbers only.")).toBeVisible();
  await main.getByLabel("Symbol", { exact: true }).fill("SUN");
  // The live preview follows the form.
  const preview = main.getByRole("complementary", { name: "Preview" });
  await expect(preview).toContainText("Sunrise Coin");
  await main.getByRole("button", { name: "Next" }).click();

  // Step 2: a token with taxes shows its rules in the preview.
  await expect(main.getByRole("heading", { name: /Step 2/ })).toBeVisible();
  await main.getByRole("radio", { name: /Token with taxes/ }).check();
  await main.getByRole("textbox", { name: "Buy tax (%)" }).fill("12");
  await main.getByRole("button", { name: "Next: Review" }).click();
  await expect(main.getByText("The buy tax can be at most 10%.")).toBeVisible();
  await main.getByRole("textbox", { name: "Buy tax (%)" }).fill("0");
  await expect(preview).toContainText("This token can never");
  await expect(preview).toContainText("block anyone from selling");
  await main.getByRole("button", { name: "Next: Review" }).click();

  // Step 3 on BNB Chain: nothing asks a wallet before one is connected and the person presses Create.
  await expect(main.getByRole("heading", { name: /Step 3/ })).toBeVisible();
  await expect(main.getByText("Token creation isn't open on BNB Chain yet.")).toHaveCount(0);
  // "What buyers will see" previews the token scanner's own checks and levels, never a verdict.
  const buyers = main.getByRole("region", { name: "What buyers will see" });
  await expect(buyers).toContainText("Buying is blocked until trading opens");
  await expect(buyers).toContainText("No more tokens can be minted");
  await expect(buyers).not.toContainText(/\bsafe\b/i);
  await expect(main.getByRole("heading", { name: "What happens when you press Create" })).toBeVisible();
});

test("the beginner guide explains each choice and the help panels link to it", async ({ page }) => {
  await page.goto("/en/token-creator/guide");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  for (const id of ["before", "supply", "owner", "taxes", "liquidity", "lock", "renounce", "glossary"])
    await expect(main.locator(`section#${id}`)).toBeVisible();
  // Live on BNB Chain, so the guide is published for search engines.
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  expect(robots).not.toContain("noindex");
  await page.goto("/en/token-creator/new");
  await main.getByRole("button", { name: "More about: Symbol" }).click();
  await expect(main.getByRole("link", { name: "Learn more" }).first()).toHaveAttribute(
    "href",
    /\/token-creator\/guide#basics$/,
  );
});

test("My tokens asks for a wallet, and a result link for an unknown transaction says so", async ({ page }) => {
  await page.goto("/en/token-creator/mine");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "My tokens", level: 1 })).toBeVisible();
  await expect(main.getByText("Connect your wallet to see the tokens it created.")).toBeVisible();
  await page.goto(`/en/token-creator/done/bsc/0x${"ab".repeat(32)}`);
  await expect(page.locator("#main").getByText("Transaction not found")).toBeVisible();
  await expect(page.locator("#main").getByText("Token creation isn't open on BNB Chain yet.")).toHaveCount(0);
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  expect(robots).toContain("noindex");
});

test("a fixed-supply token with no owner: buyers see that nobody can mint, never 'Owner can mint'", async ({
  page,
}) => {
  await page.goto("/en/token-creator/new");
  const main = page.locator("#main");
  // The example is the owner's screenshot case: standard, fixed supply, no owner.
  await main.getByRole("button", { name: "Load example" }).click();
  await main.getByRole("button", { name: "Next" }).click();
  await expect(main.getByRole("heading", { name: /Step 2/ })).toBeVisible();
  await main.getByRole("button", { name: "Next: Review" }).click();
  const buyers = main.getByRole("region", { name: "What buyers will see" });
  await expect(buyers).toContainText("Nobody can mint new tokens");
  await expect(buyers).not.toContainText("Owner can mint");
  await expect(buyers).not.toContainText(/\bsafe\b/i);
});
