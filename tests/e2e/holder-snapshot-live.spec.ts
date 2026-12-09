import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/**
 * Holder Snapshot against live data (task 8b): a token small enough for a full snapshot, USDT on BNB Chain "now"
 * (too big: GoPlus's largest holders, read on-chain, within 10 seconds) and USDT at a past block (Pro: today's largest
 * holders' balances at that block from an archive node).
 */
const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";
/** A small Ethereum token (about 200 transfers on 2026-12-09), so the full snapshot runs in seconds. */
const SMALL = "0x3261d8c93426631e9fd5201032c8483e3be5770d";

test.describe("live", () => {
  test.use(asPlan("pro"));
  test.setTimeout(240_000);

  test("USDT on BNB Chain now: GoPlus's largest holders within 10 seconds, nothing counted", async ({ page }) => {
    const jobs: string[] = [];
    page.on("request", (r) => {
      if (/\/api\/v1\/holder-snapshots\/[0-9a-f]{32}/.test(r.url())) jobs.push(r.url());
    });
    await page.goto(`/en/tools/holder-snapshot?chain=bsc&token=${USDT_BSC}`);
    await expect(page.getByLabel("Token contract", { exact: true })).toHaveValue(USDT_BSC);
    const started = Date.now();
    await page.getByTestId("snapshot-start").click();
    const result = page.getByTestId("holder-snapshot-result");
    await expect(result).toContainText("Largest holders of USDT on BNB Chain", { timeout: 10_000 });
    expect(Date.now() - started).toBeLessThan(10_000);
    await expect(page.getByTestId("snapshot-source")).toContainText("from GoPlus, balances checked on-chain");
    await expect(page.getByTestId("snapshot-big")).toContainText("no daily snapshot was used");
    expect(await result.getByTestId("holder-row").count()).toBeGreaterThan(5);
    expect(jobs).toEqual([]);
  });

  test("USDT on BNB Chain at a past block: an honest note, then today's largest holders at that block", async ({
    page,
  }) => {
    await page.goto(`/en/tools/holder-snapshot?chain=bsc&token=${USDT_BSC}`);
    await page.getByLabel("A block number").check();
    await page.getByLabel("Block number", { exact: true }).fill("90000000");
    await page.getByTestId("snapshot-start").click();
    await expect(page.getByTestId("snapshot-past")).toContainText("Nothing was counted", { timeout: 30_000 });
    await page.getByTestId("snapshot-leaders").click();
    const result = page.getByTestId("holder-snapshot-result");
    await expect(result).toContainText("Today's largest holders of USDT at block 90,000,000", { timeout: 60_000 });
    await expect(page.getByTestId("snapshot-source")).toContainText("balances read at block 90,000,000");
    expect(await result.getByTestId("holder-row").count()).toBeGreaterThan(3);
  });

  test("a smaller token gets the full snapshot with progress", async ({ page }) => {
    await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${SMALL}`);
    await page.getByTestId("snapshot-start").click();
    const result = page.getByTestId("holder-snapshot-result");
    await expect(result).toContainText(/on Ethereum at block/, { timeout: 120_000 });
    await expect(page.getByTestId("snapshot-big")).toHaveCount(0);
    await expect(result.getByTestId("holder-row").first()).toBeVisible();
    await expect(page.getByTestId("snapshot-airdrop")).toBeVisible();
  });
});
