import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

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

const ENS_SAFE = "/en/address/0xCF60916b6CB4753f58533808fA610FcbD4098Ec0?chains=ethereum";

test("a free plan sees the Safe's transactions as a Pro section, with no data behind it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(ENS_SAFE);
  const safe = page.getByTestId("safe-multisig");
  await expect(safe.getByTestId("safe-threshold")).toBeVisible({ timeout: 60_000 });
  await expect(safe.getByRole("heading", { name: "Transactions" })).toBeVisible();
  await expect(safe.getByRole("link", { name: /See Pro/ })).toBeVisible();
  await expect(safe.getByTestId("safe-transactions")).toHaveCount(0);
});

test.describe("Pro", () => {
  test.use(asPlan("pro"));

  test("Pro lists the Safe's transactions from Safe's service, or says it couldn't be read", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(ENS_SAFE);
    const list = page.getByTestId("safe-multisig").getByTestId("safe-transactions");
    await expect(list).toBeVisible({ timeout: 60_000 });
    const unavailable = list.getByText(/couldn't be read right now/);
    test.skip(await unavailable.isVisible(), "Safe's Transaction Service didn't answer (live data).");
    await expect(list).toContainText("Waiting for signatures (");
    await expect(list).toContainText("Latest executed");
    // The ENS multisig has executed transactions; each links to its on-chain transaction.
    await expect(list.getByRole("link", { name: "View transaction" }).first()).toHaveAttribute(
      "href",
      /^\/en\/tx\/0x[0-9a-f]{64}$/,
    );
    await expect(list).toContainText("aren't on the chain until a signer executes them");
  });
});
