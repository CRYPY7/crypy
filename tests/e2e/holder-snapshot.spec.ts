import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/**
 * Holder Snapshot with fixed API answers (page.route): the request that leaves the browser, following the job, the
 * free preview with its unlock offer, and the full list with exports once unlocked.
 */
const TOKEN = "0x6982508145454Ce325dDbE47a25d4ec3d2311933";
const ID = "0123456789abcdef0123456789abcdef";
const address = (i: number) => "0x" + i.toString(16).padStart(40, "0");
const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, k) => {
    const i = from + k;
    return {
      rank: i + 1,
      address: address(i + 1),
      balance: String(10n ** 18n * BigInt(1000 - i)),
      share: (1000 - i) / 1_000_000,
      type: i === 0 ? "contract" : "wallet",
      label: i === 0 ? "pool" : null,
      labelName: i === 0 ? "Uniswap v2" : null,
      corrected: i === 2,
    };
  });

const done = (unlocked: boolean, list: ReturnType<typeof rows>) => ({
  ok: true,
  data: {
    id: ID,
    chain: "ethereum",
    block: "21000000",
    status: "done",
    transfers: 4200,
    token: { address: TOKEN.toLowerCase(), name: "Pepe", symbol: "PEPE", decimals: 18 },
    summary: {
      holders: 120,
      held: "1",
      totalSupply: String(10n ** 24n),
      top10: 0.0099,
      top50: 0.049,
      corrected: 1,
      verified: 120,
    },
    checked: true,
    unlocked,
    unlockCredits: 2,
    tier: "free",
    scanCredits: 5,
    offset: 0,
    rows: list,
    // Holder charts come with the full list only.
    charts: unlocked
      ? {
          distribution: [
            { id: "over1", holders: 0, share: 0 },
            { id: "over01", holders: 120, share: 0.0999 },
            { id: "over001", holders: 0, share: 0 },
            { id: "over0001", holders: 0, share: 0 },
            { id: "rest", holders: 0, share: 0 },
          ],
          growth: [
            { day: "2026-11-01", holders: 40 },
            { day: "2026-11-15", holders: 90 },
            { day: "2026-12-01", holders: 120 },
          ],
        }
      : null,
  },
  meta: { sources: [], fetchedAt: "2026-12-04T00:00:00Z" },
});

test.describe("as Pro (exports are Pro only)", () => {
  test.use(asPlan("pro"));

  test("Holder Snapshot follows a job, shows the free preview and unlocks the full list", async ({ page }) => {
    const started: unknown[] = [];
    let polls = 0;
    let unlocked = false;
    await page.route("**/api/v1/holder-snapshots", async (route) => {
      started.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } });
    });
    await page.route(`**/api/v1/holder-snapshots/${ID}*`, async (route) => {
      if (route.request().method() === "POST") {
        unlocked = true;
        return route.fulfill({ json: { ok: true, data: { unlocked: true, credits: 2 }, meta: { sources: [] } } });
      }
      polls += 1;
      if (polls === 1) {
        return route.fulfill({
          json: { ok: true, data: { id: ID, status: "running", transfers: 2000, pages: 2 }, meta: { sources: [] } },
        });
      }
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return route.fulfill({ json: done(unlocked, unlocked ? rows(offset, 120 - offset) : rows(0, 50)) });
    });

    await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`);
    await expect(page.getByLabel("Token contract", { exact: true })).toHaveValue(TOKEN);
    await page.getByTestId("snapshot-start").click();
    await expect(page.getByTestId("snapshot-progress")).toContainText("2,000 transfers");
    const result = page.getByTestId("holder-snapshot-result");
    await expect(result).toContainText("PEPE on Ethereum at block 21,000,000", { timeout: 10_000 });
    expect(started).toEqual([{ chain: "ethereum", token: TOKEN }]);
    await expect(result.getByTestId("holder-row")).toHaveCount(50);
    await expect(page.getByTestId("snapshot-whales")).toContainText("No whales");
    // The fixed answer's holders hold far less than the supply: the page says so.
    await expect(page.getByTestId("snapshot-missing")).toContainText("isn't held by anyone in this list");
    await expect(result).toContainText("Liquidity pool: Uniswap v2");
    await expect(page.getByTestId("snapshot-locked")).toContainText("Showing the 50 largest of 120 holders");
    await expect(page.getByTestId("snapshot-export")).toHaveCount(0);
    // Charts are part of the full list: a Pro link until then.
    await expect(page.getByTestId("snapshot-charts-locked")).toContainText("Holder charts");
    await expect(page.getByTestId("snapshot-charts")).toHaveCount(0);

    await page.getByLabel("Wallets only (hide contracts, pools, lock contracts and burn addresses)").check();
    await expect(result.getByTestId("holder-row")).toHaveCount(49);
    await page.getByLabel("Wallets only (hide contracts, pools, lock contracts and burn addresses)").uncheck();

    await page.getByTestId("snapshot-unlock").click();
    await expect(page.getByTestId("snapshot-locked")).toHaveCount(0);
    await expect(page.getByTestId("snapshot-export")).toBeVisible();
    const charts = page.getByTestId("snapshot-charts");
    await expect(charts.getByRole("heading", { name: "How the supply is spread" })).toBeVisible();
    await expect(charts.getByRole("row", { name: /0\.1% to 1%/ })).toContainText("120");
    await expect(charts.getByRole("img", { name: /Holders from Nov 1, 2026 to Dec 1, 2026: 40 to 120/ })).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(result.getByTestId("holder-row")).toHaveCount(120);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("crypy-holders-PEPE-ethereum-21000000.csv");
  });
});

test("visitors: snapshots need a sign-in, and an unlocked list's exports point to Pro", async ({ page }) => {
  await page.route("**/api/v1/holder-snapshots", (route) =>
    route.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } }),
  );
  await page.route(`**/api/v1/holder-snapshots/${ID}*`, (route) => route.fulfill({ json: done(true, rows(0, 120)) }));
  await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`);
  await expect(page.getByText(/Holder snapshots need a free sign-in with your wallet/)).toBeVisible();
  await page.getByTestId("snapshot-start").click();
  await expect(page.getByTestId("holder-snapshot-result")).toContainText("PEPE on Ethereum", { timeout: 10_000 });
  await expect(page.getByTestId("snapshot-export")).toHaveCount(0);
  await expect(page.getByTestId("snapshot-export-pro")).toContainText("Exports (CSV, Excel and JSON) are part of Pro.");
});

test("Holder Snapshot checks the address and explains a refusal", async ({ page }) => {
  await page.route("**/api/v1/holder-snapshots", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { refused: "daily", perDay: 2, resetsAt: "2026-12-05T00:00:00Z" },
        meta: { sources: [] },
      },
    }),
  );
  await page.goto("/en/tools/holder-snapshot");
  await page.getByTestId("snapshot-start").click();
  await expect(page.getByTestId("holder-snapshot").getByRole("alert")).toContainText("0x followed by 40 letters");
  await page.getByLabel("Token contract", { exact: true }).fill(TOKEN);
  await page.getByTestId("snapshot-start").click();
  await expect(page.getByTestId("holder-snapshot").getByRole("alert")).toContainText(
    "You've used today's 2 snapshots. More from 00:00 UTC",
  );
});
