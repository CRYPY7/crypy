import { TEST_WALLET, rpc } from "./anvil";
import { createToken } from "./create";
import { expect, installWallet, test, walletCalls } from "./wallet";

/**
 * Token Creator end to end on the local BNB Chain fork: the real CRYPY factories (already deployed on BNB Chain),
 * the real create page, the test wallet, and the result page and My tokens read by CRYPY's server from the same fork.
 */

test("creates a standard token on the fork and shows it on the result page and in My tokens", async ({ page }) => {
  await installWallet(page);
  const before = BigInt(await rpc<string>("eth_getBalance", [TEST_WALLET, "latest"]));
  const main = await createToken(page, { name: "Fork Sunrise", symbol: "FSUN" });
  expect(await walletCalls(page)).toContain("eth_sendTransaction");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByText("Fork Sunrise").first()).toBeVisible({ timeout: 60_000 });
  // Sourcify line: the fork's token isn't on Sourcify, so never "verified" (and nothing is sent there from a fork).
  const verify = main.locator("section[aria-labelledby=tc-verify]");
  await expect(verify).toContainText("Sourcify");
  await expect(verify).not.toContainText("Verified on");
  await expect(verify).toContainText("BscScan");
  await expect(verify).toContainText("Not checked by CRYPY");
  const after = BigInt(await rpc<string>("eth_getBalance", [TEST_WALLET, "latest"]));
  expect(after).toBeLessThan(before); // the fee and gas were paid on the fork

  await page.goto("/en/token-creator/mine");
  await expect(page.getByRole("cell", { name: /Fork Sunrise/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("tc-mine-verification").first()).toContainText("Sourcify");
});
