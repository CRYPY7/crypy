import { expect, test } from "@playwright/test";

/**
 * Add Liquidity (TC-3) in the public test-network mode (owner decision 2026-12-07): open on BNB Chain Testnet and
 * Sepolia with a clear note, main networks not offered yet. The panel reads pools only after a token is entered and
 * never asks a wallet before the person presses the button.
 */

test("the page is open on test networks only, with the test-coin note and a 'Testnet' tag in the menu", async ({
  page,
}) => {
  await page.goto("/en/tools/add-liquidity?chain=sepolia");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Add Liquidity", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Open on test networks" })).toBeVisible();
  await expect(main.getByText("Coins and tokens on a test network have no value.")).toBeVisible();
  await expect(main.getByText("This tool isn't live yet")).toHaveCount(0);

  const network = main.getByRole("combobox", { name: "Network" });
  await expect(network.getByRole("option")).toHaveText(["BNB Chain Testnet", "Sepolia (Ethereum testnet)"]);
  // The link's network is kept.
  await expect(network).toHaveValue("sepolia");

  // A bad address is explained; nothing is read for it.
  await main.getByTestId("liquidity-token").fill("0x1234");
  await expect(main.getByText(/isn't a valid contract address/)).toBeVisible();
  await expect(main.getByText("CRYPY takes no fee and never holds your coins.", { exact: false })).toBeVisible();

  // The desktop menu tags the tool (the group may be folded, so the text is checked, not its visibility).
  await expect(page.locator('#tools-sidebar a[href="/en/tools/add-liquidity"]')).toContainText("Testnet");
});
