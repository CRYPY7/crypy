import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** F-104: a token's v2 pools, read live from the chain (USDT on BNB Chain has a PancakeSwap v2 pool with WBNB). */
test("pool lookup: finds USDT/WBNB on PancakeSwap v2 with reserves and a price", async ({ page }) => {
  await page.goto("/en/tools/pool-lookup", { waitUntil: "networkidle" });
  const main = page.getByRole("main");
  await expect(main.getByText("Exchanges checked:", { exact: false })).toBeVisible();

  await main.getByLabel("Token address").fill("0x1234");
  await main.getByRole("button", { name: "Find pools" }).click();
  await expect(main.getByText("Enter a token address (0x followed by 40 characters).")).toBeVisible();

  await main.getByRole("button", { name: "Try an example (USDT on BNB Chain)" }).click();
  const results = main.getByTestId("pool-results");
  await expect(results.getByRole("heading", { name: "USDT / WBNB pools" })).toBeVisible({ timeout: 20_000 });
  const pancake = results.getByTestId("pool-pancakeswap-v2");
  await expect(pancake).toContainText("Pool found");
  await expect(pancake).toContainText("0x16b9a82891338f9bA80E2D6970FddA79D1eb0daE");
  await expect(pancake).toContainText("USDT in the pool");
  await expect(pancake).toContainText(/1 USDT = [\d.,]+ WBNB/);
  await expect(results.getByRole("link", { name: "Check this token on Token Security →" })).toHaveAttribute(
    "href",
    "/en/token/bsc/0x55d398326f99059fF775485246999027B3197955",
  );
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("pool lookup: a pair nobody has pooled shows the future address; opened from a link", async ({ page }) => {
  // A stand-in answer (the page's handling of "no pool" is what is tested; the reader has unit tests).
  await page.route("**/api/v1/pool-lookup**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          error: null,
          lookup: {
            chain: "ethereum",
            a: { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", symbol: "DAI", decimals: 18 },
            b: { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", symbol: "WETH", decimals: 18 },
            checkedAt: 0,
            pools: [
              {
                dexId: "uniswap-v2",
                exchange: "Uniswap v2",
                address: "0xA478c2975Ab1Ea89e8196811F51A7B7Ade33eB11",
                exists: false,
                reserveA: null,
                reserveB: null,
                lpSupply: null,
              },
            ],
          },
        },
        meta: { fetchedAt: "", sources: ["rpc"] },
      },
    }),
  );
  await page.goto("/en/tools/pool-lookup?chain=ethereum&a=0x6B175474E89094C44Da98b954EedeAC495271d0F");
  const pool = page.getByTestId("pool-uniswap-v2");
  await expect(pool).toContainText("No pool yet");
  await expect(pool).toContainText("Nobody has added liquidity for this pair on this exchange.");
  await expect(page.getByLabel("Network")).toHaveValue("ethereum");
});
