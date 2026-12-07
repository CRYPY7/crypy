import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/** Portfolio's networks per plan (2026-12-05 plan): free accounts add one network; visitors see how to get one. */
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

async function oneWallet(page: import("@playwright/test").Page) {
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }], snapshot: null }),
      ),
    VITALIK,
  );
  await page.reload();
}

test.describe("free account", () => {
  test.use(asPlan("free"));

  test("chooses one more network; the balances are read again with it, and the choice is kept", async ({ page }) => {
    test.setTimeout(120_000);
    await oneWallet(page);
    const networks = page.getByTestId("portfolio-networks");
    await expect(networks).toContainText("Included: Ethereum, BNB Chain.");
    const select = networks.getByLabel("One more network:");
    await expect(select).toBeEnabled({ timeout: 60_000 });
    // Ethereum and BNB Chain are always included, so they aren't offered as the extra one.
    await expect(select.locator("option", { hasText: "Ethereum" })).toHaveCount(0);
    const asked = page.waitForRequest((r) => r.url().includes("/portfolio?extra=base"));
    await select.selectOption("base");
    await asked;
    expect(await page.evaluate(() => localStorage.getItem("crypy.portfolioExtraChain"))).toBe("base");
    await page.reload();
    await expect(page.getByTestId("portfolio-networks").getByLabel("One more network:")).toHaveValue("base");
  });
});

test("a visitor sees the included networks and how to add one; a stored choice can't widen the scan", async ({
  page,
  request,
}) => {
  await oneWallet(page);
  const networks = page.getByTestId("portfolio-networks");
  await expect(networks).toContainText("Sign in with your wallet (free) to add one more network.");
  await expect(networks.getByRole("combobox")).toHaveCount(0);
  await expect(networks.getByRole("link", { name: "Pro reads every network" })).toHaveAttribute("href", "/en/pro");
  // The API refuses an "extra" network that isn't one, and ignores a real one for a visitor.
  expect((await request.get(`/api/v1/address/${VITALIK}/portfolio?extra=nowhere`)).status()).toBe(400);
  expect((await request.get(`/api/v1/address/${VITALIK}/portfolio?extra=bsc`)).status()).toBe(400);
});
