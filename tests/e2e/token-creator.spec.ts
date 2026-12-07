import { expect, test } from "@playwright/test";

/**
 * Token Creator (revenue Phase B), in the public test-network mode (owner decision 2026-12-07): the factories are on
 * BNB Chain Testnet and Sepolia only, so the tool is open there, says so, and the main networks show "Coming soon".
 */

test("the landing page says it's open on test networks, with the fees, the never-list and the create link", async ({
  page,
}) => {
  await page.goto("/en/tools/token-creator");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Token Creator", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Open on test networks" })).toBeVisible();
  await expect(main.getByText(/free test coins, which have no value/)).toBeVisible();
  await expect(main.getByText("This tool isn't live yet")).toHaveCount(0);
  const fees = main.getByRole("table");
  const row = (name: string) => fees.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("BNB Chain")).toContainText(/0\.1 BNB\s*0\.15 BNB/);
  await expect(row("Ethereum")).toContainText(/0\.03 ETH\s*0\.05 ETH/);
  await expect(main.getByRole("heading", { name: "What a CRYPY token can never do" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Create a token" })).toHaveAttribute("href", "/en/token-creator/new");
  await expect(main.getByText(/milestone/i)).toHaveCount(0);
});

test("the create page starts on a test network, shows the main networks as coming, and checks each step", async ({
  page,
}) => {
  await page.goto("/en/token-creator/new");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Create your token", level: 1 })).toBeVisible();
  // Test networks only: a clear note, the main networks listed as "Coming soon" and not pickable.
  await expect(main.getByText("Coins and tokens on a test network have no value.").first()).toBeVisible();
  const networks = main.getByRole("group", { name: /Network/ });
  await expect(networks.getByRole("radio", { name: /^BNB Chain Coming soon$/ })).toBeDisabled();
  await expect(networks.getByRole("radio", { name: /^Ethereum Coming soon$/ })).toBeDisabled();
  await expect(networks.getByRole("radio", { name: /^BNB Chain Testnet$/ })).toBeChecked();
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

  // Step 3 on the test network: nothing asks a wallet before one is connected and the person presses Create.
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
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toContain("noindex");
  await page.goto("/en/token-creator/new");
  await main.getByRole("button", { name: "More about: Symbol" }).click();
  await expect(main.getByRole("link", { name: "Learn more" }).first()).toHaveAttribute(
    "href",
    /\/token-creator\/guide#basics$/,
  );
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
