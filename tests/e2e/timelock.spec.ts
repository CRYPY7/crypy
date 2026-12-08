import { expect, test } from "@playwright/test";

/** F-174: an address that is a timelock shows its type, delay and recent operations, read on-chain. */
test("address page shows a Compound-style timelock (Uniswap governance)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/address/0x1a9C8182C09F50C8318d769245beA52c32BE35BC?chains=ethereum");
  // While the page reloads itself (a chain still reading), a hidden copy of the card can be in the page for a moment.
  const card = page.getByTestId("timelock").filter({ visible: true });
  await expect(page.getByRole("heading", { name: "Timelock on Ethereum" })).toBeVisible({ timeout: 60_000 });
  await expect(card.getByTestId("timelock-kind")).toHaveText("Compound-style Timelock");
  await expect(card.getByTestId("timelock-delay")).toHaveText("2 days");
  await expect(card).toContainText("Time to run once ready");
  await expect(card.getByTestId("timelock-operations")).toContainText("Recently scheduled operations (");
  await expect(card.getByTestId("timelock-coverage")).toContainText(/Searched the last [\d,]+ blocks|didn't return/);
  await expect(card).not.toContainText(/\bsafe\b/i);
});

test("address page shows an OpenZeppelin TimelockController, and no card for other contracts", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/address/0xE6841D92B0C345144506576eC13ECf5103aC7f49?chains=ethereum");
  // While the page reloads itself (a chain still reading), a hidden copy of the card can be in the page for a moment.
  const card = page.getByTestId("timelock").filter({ visible: true });
  await expect(card.getByTestId("timelock-kind")).toHaveText("OpenZeppelin TimelockController", { timeout: 60_000 });
  await expect(card.getByTestId("timelock-delay")).toHaveText("3 days");
  await page.goto("/en/address/0xdAC17F958D2ee523a2206206994597C13D831ec7?chains=ethereum");
  await expect(page.getByRole("heading", { name: /Found on|No activity found/ }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("timelock")).toHaveCount(0);
});
