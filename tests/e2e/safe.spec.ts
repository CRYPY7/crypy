import { expect, test } from "@playwright/test";

/** F-166: an address that is a Safe shows its signers and setup, read on-chain (the ENS multisig on Ethereum). */
test("address page shows a Safe's signers, threshold and modules", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/address/0xCF60916b6CB4753f58533808fA610FcbD4098Ec0?chains=ethereum");
  const safe = page.getByTestId("safe-multisig");
  await expect(page.getByRole("heading", { name: "Safe multisig on Ethereum" })).toBeVisible({ timeout: 60_000 });
  await expect(safe.getByTestId("safe-threshold")).toHaveText(/^\d+ of \d+ signers must approve each transaction$/);
  expect(await safe.getByTestId("safe-owners").getByRole("link").count()).toBeGreaterThan(1);
  await expect(safe.getByTestId("safe-modules")).toContainText("Modules (");
  await expect(safe).toContainText("Safe version");
  // A plain wallet has no Safe card.
  await page.goto("/en/address/0x000000000000000000000000000000000000dEaD?chains=ethereum");
  await expect(page.getByRole("heading", { name: /Found on|No activity found/ }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("safe-multisig")).toHaveCount(0);
});
