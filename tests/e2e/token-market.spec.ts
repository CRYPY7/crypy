import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

// These tests cover the full (Pro) views; the free views are covered in tests/e2e/plan-limits.spec.ts.
test.use(asPlan("pro"));

/**
 * Token Market tab with a fixed API answer (page.route): tabs, pool and candle-size requests, figures, chart, trades,
 * liquidity changes and warnings. The token header itself is read live, as on the Security tab.
 */
const CAKE = "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82";
const POOL_A = "0x7f51c8AaA6B0599aBd16674e2b17FEc7a9f674A1";
const POOL_B = "0x133B3D95bAD5405d14d53473671200e9342896BF";
const USDT = "0x55d398326f99059fF775485246999027B3197955";
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const WALLET = "0x" + "d".repeat(40);
const E18 = 10n ** 18n;
const now = Math.floor(Date.now() / 1000);
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");

const answer = (pool: string, tf: string) => ({
  ok: true,
  data: {
    token: { address: CAKE, symbol: "CAKE", name: "PancakeSwap Token", decimals: 18 },
    pools: [
      {
        address: POOL_A,
        dex: "PancakeSwap v3",
        fee: 2500,
        quote: { address: USDT, symbol: "USDT", decimals: 18, role: "stable" },
        liquidityUsd: 760_000,
      },
      {
        address: POOL_B,
        dex: "PancakeSwap v3",
        fee: 2500,
        quote: { address: WBNB, symbol: "WBNB", decimals: 18, role: "wrapped-native" },
        liquidityUsd: 2_000,
      },
    ],
    pool,
    quoteUsd: pool === POOL_A ? 1 : 600,
    timeframe: tf,
    candles: [
      { time: now - 3 * 900 - (now % 900), open: 2.0, high: 2.1, low: 1.95, close: 2.05, volume: 1500, trades: 3 },
      { time: now - 2 * 900 - (now % 900), open: 2.05, high: 2.2, low: 2.0, close: 2.1, volume: 900, trades: 2 },
      { time: now - (now % 900), open: 2.1, high: 2.1, low: 1.9, close: 1.92, volume: 2400, trades: 4 },
    ],
    trades: [
      {
        hash: hash(1),
        block: 100,
        time: now - 30,
        side: "sell",
        base: String(100n * E18),
        quote: String(192n * E18),
        price: 1.92,
        party: WALLET,
      },
      {
        hash: hash(2),
        block: 99,
        time: now - 600,
        side: "buy",
        base: String(50n * E18),
        quote: String(105n * E18),
        price: 2.1,
        party: WALLET,
      },
    ],
    liquidity: [
      {
        hash: hash(3),
        block: 98,
        time: now - 900,
        kind: "remove",
        base: String(10n * E18),
        quote: String(20n * E18),
        party: WALLET,
      },
    ],
    // F-115: as the server works it out (lib/market/liquidity-history.ts); here 60% of the paired side left this week.
    liquidityHistory: {
      adds: 0,
      removes: 1,
      lastAdd: null,
      lastRemove: now - 900,
      added: "0",
      removed: String(20n * E18),
      removedShare: 0.6,
      warning: "large-removal",
      windowCovered: false,
      coveredFrom: now - 172_800,
    },
    stats: { last: 1.92, change: -0.04, volume: 4800, buys: 5, sells: 4, covered: 172_800 },
    coverage: { from: now - 172_800, complete: false, transfers: 6000, stale: false, readAt: Date.now() },
    warnings: ["one-pool"],
  },
  meta: { sources: [], fetchedAt: new Date().toISOString() },
});

test("Market tab shows pools, figures, chart and trades, and asks again for another pool or candle size", async ({
  page,
}) => {
  const asked: { pool: string | null; tf: string | null }[] = [];
  await page.route(`**/api/v1/token/bsc/${CAKE}/market*`, async (route) => {
    const url = new URL(route.request().url());
    const pool = url.searchParams.get("pool");
    const tf = url.searchParams.get("tf");
    asked.push({ pool, tf });
    await route.fulfill({ json: answer(pool ?? POOL_A, tf ?? "15m") });
  });
  await page.goto(`/en/token/bsc/${CAKE}`);
  await page.getByRole("navigation", { name: "Token sections" }).getByRole("link", { name: "Market" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/token/bsc/${CAKE}/market$`));
  const market = page.getByTestId("token-market");
  await expect(market).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "Token sections" }).getByText("Market")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(market).toContainText("$1.92");
  await expect(market).toContainText("-4%");
  await expect(market).toContainText("5 buys · 4 sells");
  await expect(page.getByTestId("market-warning")).toContainText("Almost all liquidity is in one pool");
  await expect(page.getByTestId("market-chart").locator("canvas").first()).toBeVisible();
  await expect(page.getByTestId("market-trade")).toHaveCount(2);
  await expect(page.getByTestId("market-trade").first()).toContainText("Sell");
  await expect(market).toContainText("The 6,000 most recent token movements were read");
  await expect(market).toContainText("Removed");
  await expect(page.getByTestId("liquidity-history")).toContainText("additions 0 · removals 1");
  await expect(page.getByTestId("liquidity-history")).toContainText("Last added: none in the history read.");
  const removal = page.getByTestId("liquidity-removal-warning");
  await expect(removal).toContainText("Large liquidity removal.");
  await expect(removal).toContainText("About 60% of this pool's paired side (20 USDT, about $20 today)");
  await expect(page.getByTestId("liquidity-history")).toContainText("only goes back to");
  expect(asked[0]).toEqual({ pool: null, tf: "15m" });

  await page.getByRole("button", { name: "1h" }).click();
  await expect.poll(() => asked.at(-1)).toEqual({ pool: null, tf: "1h" });
  await expect(page.getByRole("button", { name: "1h" })).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("market-pool").selectOption(POOL_B);
  await expect.poll(() => asked.at(-1)).toEqual({ pool: POOL_B, tf: "1h" });
  await expect(market).toContainText("USD figures use today's WBNB price");
});

test("Market tab explains when trade history can't be read", async ({ page }) => {
  await page.route(`**/api/v1/token/bsc/${CAKE}/market*`, (route) =>
    route.fulfill({ json: { ok: true, data: { unavailable: "budget" }, meta: { sources: [] } } }),
  );
  await page.goto(`/en/token/bsc/${CAKE}/market`);
  await expect(page.getByTestId("market-unavailable")).toContainText("paused until 00:00 UTC", { timeout: 30_000 });
  await expect(page.getByTestId("market-unavailable").getByRole("link")).toHaveAttribute(
    "href",
    `/en/token/bsc/${CAKE}`,
  );
});

// F-125 with live chain data: the largest of the newest transfers, each with a share of supply, both sides labelled
// (or "Unknown wallet") and a transaction link. Pro: up to 20 from 3,000 transfers, no Pro note.
test("Market tab lists the largest recent transfers (Pro)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/en/token/bsc/${CAKE}/market`);
  const card = page.locator("#main").getByTestId("large-transfers");
  await expect(card.getByRole("heading", { name: "Largest recent transfers" })).toBeVisible({ timeout: 90_000 });
  if ((await card.getAttribute("data-coverage")) === "error") return;
  const rows = card.getByTestId("large-transfer-row");
  const count = await rows.count();
  expect(count).toBeLessThanOrEqual(20);
  if (count > 0) {
    await expect(rows.first()).toContainText("Cake");
    await expect(rows.first()).toContainText("of supply");
    await expect(rows.first().getByTestId("large-transfer-label")).toHaveCount(2);
    await expect(rows.first().getByRole("link", { name: "Transaction" })).toHaveAttribute(
      "href",
      /\/en\/tx\/0x[0-9a-f]{64}\?chain=bsc$/,
    );
  }
  await expect(card).toContainText("not good or bad");
  await expect(card.getByText("Unlock more with CRYPY Pro")).toHaveCount(0);
});

test.describe("visitor", () => {
  test.use(asPlan("visitor"));

  test("free plans see the 5 largest transfers and a Pro note", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/en/token/bsc/${CAKE}/market`);
    const card = page.locator("#main").getByTestId("large-transfers");
    await expect(card.getByRole("heading", { name: "Largest recent transfers" })).toBeVisible({ timeout: 90_000 });
    if ((await card.getAttribute("data-coverage")) === "error") return;
    expect(await card.getByTestId("large-transfer-row").count()).toBeLessThanOrEqual(5);
    await expect(card).toContainText("CRYPY Pro lists the 20 largest of the 3,000 newest transfers");
  });
});

// Phase 3 step 7 with live chain data: UNI's Uniswap v4 pools on Ethereum. Hook-free pools paired with a stablecoin or
// ETH show a price and tested depth; pools with hooks carry the "Hooks" badge and no price. Pro lists up to 10.
const UNI = "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984";
test("Market tab lists the token's Uniswap v4 pools (Pro)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/en/token/ethereum/${UNI}/market`);
  const card = page.locator("#main").getByTestId("v4-pools");
  await expect(card.getByRole("heading", { name: "Uniswap v4 pools" })).toBeVisible({ timeout: 90_000 });
  const rows = card.getByTestId("v4-pool-row");
  const count = await rows.count();
  if (count === 0) return await expect(card).toContainText("couldn't be read right now");
  expect(count).toBeLessThanOrEqual(10);
  await expect(rows.first()).toHaveAttribute("data-status", "priced");
  await expect(rows.first()).toContainText(/\$[\d,.]+/);
  await expect(rows.first()).toContainText("test sale with less than 5% loss");
  for (const row of await card.locator('[data-status="hooks"]').all()) {
    await expect(row.getByTestId("v4-pool-hooks")).toHaveText("Hooks");
    await expect(row).toContainText("doesn't use it for a price");
  }
  await expect(card.getByText("Unlock more with CRYPY Pro")).toHaveCount(0);
});

test.describe("visitor (v4 pools)", () => {
  test.use(asPlan("visitor"));

  test("free plans see 3 Uniswap v4 pools", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/en/token/ethereum/${UNI}/market`);
    const card = page.locator("#main").getByTestId("v4-pools");
    await expect(card.getByRole("heading", { name: "Uniswap v4 pools" })).toBeVisible({ timeout: 90_000 });
    expect(await card.getByTestId("v4-pool-row").count()).toBeLessThanOrEqual(3);
  });
});

// Phase 3 step 8 with live chain data: stETH's Curve pools on Ethereum, from Curve's own registry. The deepest is the
// ETH pool, priced and depth-tested; free plans see at most 3 pools.
const STETH = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
test("Market tab lists the token's Curve pools (Pro)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/en/token/ethereum/${STETH}/market`);
  const card = page.locator("#main").getByTestId("curve-pools");
  await expect(card.getByRole("heading", { name: "Curve pools" })).toBeVisible({ timeout: 90_000 });
  const rows = card.getByTestId("curve-pool-row");
  const count = await rows.count();
  if (count === 0) return await expect(card).toContainText("couldn't be read right now");
  expect(count).toBeLessThanOrEqual(10);
  await expect(rows.first()).toHaveAttribute("data-status", "priced");
  await expect(rows.first()).toContainText("test sale with less than 5% loss");
  await expect(rows.first().getByRole("link")).toHaveAttribute("href", /\/en\/address\/0x[0-9a-fA-F]{40}$/);
  await expect(card).toContainText("Anyone can create a Curve pool");
});

test.describe("visitor (Curve pools)", () => {
  test.use(asPlan("visitor"));

  test("free plans see 3 Curve pools", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/en/token/ethereum/${STETH}/market`);
    const card = page.locator("#main").getByTestId("curve-pools");
    await expect(card.getByRole("heading", { name: "Curve pools" })).toBeVisible({ timeout: 90_000 });
    expect(await card.getByTestId("curve-pool-row").count()).toBeLessThanOrEqual(3);
  });
});

// Phase 3 step 8b with live chain data: BAL's Balancer v2 pools on Ethereum, found from its recent trades through
// Balancer's Vault. The 80/20 BAL–WETH pool trades all the time, so it's priced and depth-tested; free plans see at most
// 3 pools.
const BAL = "0xba100000625a3754423978a60c9317c58a424e3D";
test("Market tab lists the token's Balancer pools (Pro)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/en/token/ethereum/${BAL}/market`);
  const card = page.locator("#main").getByTestId("balancer-pools");
  await expect(card.getByRole("heading", { name: "Balancer pools" })).toBeVisible({ timeout: 90_000 });
  const rows = card.getByTestId("balancer-pool-row");
  const count = await rows.count();
  if (count === 0) return await expect(card).toContainText(/couldn't be (read|searched)/);
  expect(count).toBeLessThanOrEqual(10);
  await expect(rows.first()).toHaveAttribute("data-status", "priced");
  await expect(rows.first()).toContainText("test sale with less than 5% loss");
  await expect(rows.first().getByRole("link")).toHaveAttribute("href", /\/en\/address\/0x[0-9a-fA-F]{40}$/);
  await expect(card).toContainText("Anyone can create a Balancer pool");
});

test.describe("visitor (Balancer pools)", () => {
  test.use(asPlan("visitor"));

  test("free plans see 3 Balancer pools", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/en/token/ethereum/${BAL}/market`);
    const card = page.locator("#main").getByTestId("balancer-pools");
    await expect(card.getByRole("heading", { name: "Balancer pools" })).toBeVisible({ timeout: 90_000 });
    expect(await card.getByTestId("balancer-pool-row").count()).toBeLessThanOrEqual(3);
  });
});
