import { expect, test } from "@playwright/test";

/**
 * Liquidity Manager (TC-3 parts 1 and 2): live since the Token Creator went live on BNB Chain (2026-12-08). It uses the
 * exchanges' own routers, so it offers both main networks, and the test networks stay open with a clear note. The panels
 * read pools only after a token is entered and never ask a wallet before the person presses a button.
 */

test("the page is live on the main and test networks, with the test-coin note and no 'Testnet' tag", async ({
  page,
}) => {
  await page.goto("/en/tools/add-liquidity?chain=sepolia");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Liquidity Manager", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Open on test networks" })).toHaveCount(0);
  await expect(main.getByText("Coins and tokens on a test network have no value.")).toBeVisible();
  await expect(main.getByText("This tool isn't live yet")).toHaveCount(0);

  const network = main.getByRole("combobox", { name: "Network" });
  await expect(network.getByRole("option")).toHaveText([
    "BNB Chain",
    "Ethereum",
    "BNB Chain Testnet",
    "Sepolia (Ethereum testnet)",
  ]);
  // The link's network is kept.
  await expect(network).toHaveValue("sepolia");

  // A bad address is explained; nothing is read for it.
  await main.getByTestId("liquidity-token").fill("0x1234");
  await expect(main.getByText(/isn't a valid contract address/)).toBeVisible();
  await expect(main.getByText("CRYPY takes no fee and never holds your coins.", { exact: false })).toBeVisible();

  // The desktop menu no longer tags the tool as test-network only (the group may be folded, so the text is checked).
  await expect(page.locator('#tools-sidebar a[href="/en/tools/add-liquidity"]')).not.toContainText("Testnet");
});

test("the test-coin note shows only while a test network is chosen, on every tab", async ({ page }) => {
  const note = page.locator("#main").getByText("Coins and tokens on a test network have no value.");
  const network = page.locator("#main").getByRole("combobox", { name: "Network" });
  for (const tab of ["", "?tab=remove", "?tab=pools"]) {
    await page.goto(`/en/tools/add-liquidity${tab}`);
    // Every tab starts on BNB Chain (a main network): no note.
    await expect(network).toHaveValue("bsc");
    await expect(note, tab || "add").toHaveCount(0);
    await network.selectOption("bsc-testnet");
    await expect(note, tab || "add").toBeVisible();
    await network.selectOption("ethereum");
    await expect(note, tab || "add").toHaveCount(0);
  }
  // A link naming a test network starts with the note.
  await page.goto("/en/tools/add-liquidity?tab=remove&chain=sepolia");
  await expect(note).toBeVisible();
});

test("Add, Remove and My pools are tabs of one page, kept in the link", async ({ page }) => {
  await page.goto("/en/tools/add-liquidity");
  const main = page.locator("#main");
  const tabs = main.getByRole("tablist", { name: "Liquidity" });
  await expect(tabs.getByRole("tab")).toHaveText(["Add", "Remove", "My pools"]);
  await expect(tabs.getByRole("tab", { name: "Add" })).toHaveAttribute("aria-selected", "true");

  // Remove: the same pool choice; without a wallet nothing is read and the wallet is offered.
  await tabs.getByRole("tab", { name: "Remove" }).click();
  await expect(page).toHaveURL(/tab=remove/);
  await expect(main.getByRole("heading", { name: "Remove liquidity", level: 2 })).toBeVisible();
  await main.getByTestId("remove-token").fill("0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA");
  await expect(main.getByText("Connect your wallet to see your LP tokens and remove liquidity.")).toBeVisible();
  await expect(main.getByTestId("liquidity-remove")).toHaveCount(0);

  // My pools: a pasted address is checked before anything is read; the list's limits are explained up front.
  await tabs.getByRole("tab", { name: "My pools" }).click();
  await expect(page).toHaveURL(/tab=pools/);
  await expect(main.getByRole("heading", { name: "My pools", level: 2 })).toBeVisible();
  await main.getByTestId("pools-owner").fill("0x12");
  await expect(main.getByRole("button", { name: "Show pools" })).toBeDisabled();
  await main.getByTestId("pools-lookup").fill("0xabc");
  await expect(main.getByText(/isn't a valid contract address/).first()).toBeVisible();

  // A link straight to a tab opens it.
  await page.goto("/en/tools/add-liquidity?tab=remove&chain=sepolia");
  await expect(main.getByRole("heading", { name: "Remove liquidity", level: 2 })).toBeVisible();
  await expect(main.getByRole("combobox", { name: "Network" })).toHaveValue("sepolia");
});

test("the positions API checks its input and never needs a sign-in", async ({ request }) => {
  const bad = await request.get("/api/v1/liquidity/positions?chain=sepolia&owner=0x12");
  expect(bad.status()).toBe(400);
  const unknown = await request.get(
    "/api/v1/liquidity/positions?chain=optimism&owner=0x00000000000000000000000000000000000000A1",
  );
  expect(unknown.status()).toBe(400);
});

test("'Lock this liquidity' opens the lock form with the LP amount filled in", async ({ page }) => {
  await page.goto("/en/token-lock/new?chain=bsc-testnet&token=0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA&amount=12.5");
  await expect(page.locator("#tl-amount")).toHaveValue("12.5");
});

test("the lock form ignores anything but a plain amount in its link", async ({ page }) => {
  await page.goto("/en/token-lock/new?chain=bsc-testnet&token=0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA&amount=1e9");
  await expect(page.locator("#tl-amount")).toHaveValue("");
});
