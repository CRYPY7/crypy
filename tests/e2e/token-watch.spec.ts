import { expect, test } from "@playwright/test";

/** F-221: follow a token from its page; the Watchlist tool lists it from this browser, with price and change. */
test("star a token and see it in the browser's token watchlist", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/en/tools/watchlist");
  await expect(page.getByTestId("token-watch-empty")).toBeVisible({ timeout: 30_000 });

  await page.goto("/en/token/bsc/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82");
  const star = page.getByTestId("token-star");
  // While the page streams, a second copy of the header can exist for a moment.
  await expect(star).toHaveCount(1, { timeout: 60_000 });
  await expect(star).toHaveText("Follow token", { timeout: 60_000 });
  await star.click();
  await expect(star).toHaveText("Following");
  await expect(star).toHaveAttribute("aria-pressed", "true");

  await page.goto("/en/tools/watchlist");
  const list = page.getByTestId("token-watch");
  await expect(list.getByTestId("token-watch-row")).toHaveCount(1);
  await expect(list.getByRole("link", { name: "CAKE" })).toHaveAttribute(
    "href",
    "/en/token/bsc/0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82",
  );
  // Price from on-chain pools; the change or "—" once the answer is in.
  await expect(list.getByText(/^\$[\d.,]+$/)).toBeVisible({ timeout: 60_000 });
  await expect(list.getByTestId("token-watch-change")).toHaveText(/^([+−-][\d.,]+%|0%|—)$/);
  await expect(list.getByText(/^Safe$/)).toHaveCount(0);

  await list.getByRole("button", { name: "Stop following CAKE" }).click();
  await expect(list.getByTestId("token-watch-empty")).toBeVisible();
});
