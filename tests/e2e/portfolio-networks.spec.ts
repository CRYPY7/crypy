import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/** Portfolio reads every network on every plan (owner decision 2026-12-11). */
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

for (const tier of ["visitor", "free"] as const)
  test.describe(tier, () => {
    test.use(asPlan(tier));

    test("reads every network the wallet uses, with nothing to choose", async ({ page, request }) => {
      await oneWallet(page);
      await expect(page.getByText("Main", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("portfolio-networks")).toHaveCount(0);
      const all = await request.get(`/api/v1/address/${VITALIK}/portfolio`);
      expect(all.status()).toBe(200);
      expect(JSON.stringify(await all.json())).toContain('"base"');
      // A stored "extra" value must still name real networks.
      expect((await request.get(`/api/v1/address/${VITALIK}/portfolio?extra=nowhere`)).status()).toBe(400);
    });
  });
