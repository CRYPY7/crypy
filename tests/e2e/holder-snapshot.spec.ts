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
      if (route.request().method() === "GET") return route.fulfill({ json: { ok: true, data: { snapshots: [] } } });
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

    await page.getByLabel("Hide pools and lock contracts").check();
    await expect(result.getByTestId("holder-row")).toHaveCount(49);
    await page.getByLabel("Hide pools and lock contracts").uncheck();

    await page.getByTestId("snapshot-unlock").click();
    await expect(page.getByTestId("snapshot-locked")).toHaveCount(0);
    await expect(page.getByTestId("snapshot-export")).toBeVisible();
    const charts = page.getByTestId("snapshot-charts");
    await expect(charts.getByRole("heading", { name: "How the supply is spread" })).toBeVisible();
    await expect(charts.getByRole("row", { name: /0\.1% to 1%/ })).toContainText("120");
    await expect(charts.getByRole("img", { name: /Holders from Nov 1, 2026 to Dec 1, 2026: 40 to 120/ })).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(result.getByTestId("holder-row")).toHaveCount(120);

    // Task 8b: the airdrop helper (people at or above a minimum balance), exported as address and amount.
    await page.getByTestId("airdrop-min").fill("900");
    await expect(page.getByTestId("airdrop-count")).toHaveText("100 addresses hold 94,950 PEPE together.");
    const airdrop = page.waitForEvent("download");
    await page.getByTestId("airdrop-export").click();
    expect((await airdrop).suggestedFilename()).toBe("crypy-airdrop-PEPE-ethereum-21000000.csv");

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "CSV", exact: true }).click();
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

test.describe("task 8b: progress, cancel, and tokens too big for a full list", () => {
  test.use(asPlan("pro"));

  test("a running snapshot shows its progress and time left, and can be cancelled without being counted", async ({
    page,
  }) => {
    const actions: unknown[] = [];
    await page.route("**/api/v1/holder-snapshots", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { ok: true, data: { snapshots: [] } } })
        : route.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } }),
    );
    await page.route(`**/api/v1/holder-snapshots/${ID}*`, (route) => {
      if (route.request().method() === "POST") {
        actions.push(route.request().postDataJSON());
        return route.fulfill({ json: { ok: true, data: { cancelled: true } } });
      }
      return route.fulfill({
        json: {
          ok: true,
          data: {
            id: ID,
            status: "running",
            transfers: 10_000,
            pages: 10,
            estimate: 40_000,
            startedAt: 1_000_000,
            now: 1_010_000,
            carried: 0,
          },
        },
      });
    });
    await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`);
    await expect(page.getByTestId("snapshot-limits")).toContainText("Failed or cancelled snapshots aren't counted.");
    await page.getByTestId("snapshot-start").click();
    const progress = page.getByTestId("snapshot-progress");
    await expect(progress.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
    await expect(progress).toContainText("25% done · 10,000 of about 40,000 transfers · less than a minute left");
    await page.getByTestId("snapshot-cancel").click();
    await expect(page.getByText("Snapshot cancelled. It wasn't counted.")).toBeVisible();
    expect(actions).toEqual([{ action: "cancel" }]);
  });

  test("a big token at a past block gets an honest note, and Pro can read today's largest holders there", async ({
    page,
  }) => {
    const asked: unknown[] = [];
    await page.route("**/api/v1/holder-snapshots", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { ok: true, data: { snapshots: [] } } })
        : route.fulfill({
            json: {
              ok: true,
              data: { refused: "too-many", mode: "big", block: "20000000", estimate: 2_400_000 },
            },
          }),
    );
    await page.route("**/api/v1/token-holders", (route) => {
      asked.push(route.request().postDataJSON());
      return route.fulfill({
        json: {
          ok: true,
          data: {
            status: "ok",
            source: "goplus",
            listedAt: Date.parse("2026-12-09T00:00:00Z"),
            block: "20000000",
            holderCount: 400_000,
            supply: String(10n ** 24n),
            token: { symbol: "PEPE", name: "Pepe", decimals: 18 },
            rows: rows(0, 10).map((r) => ({ ...r, role: r.rank === 2 ? "owner" : null, checked: true })),
          },
        },
      });
    });
    await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`);
    await page.getByLabel("A block number").check();
    await page.getByLabel("Block number", { exact: true }).fill("20000000");
    await page.getByTestId("snapshot-start").click();
    await expect(page.getByTestId("snapshot-past")).toContainText(
      "this token has too many transfers. Nothing was counted.",
    );
    await page.getByTestId("snapshot-leaders").click();
    const result = page.getByTestId("holder-snapshot-result");
    await expect(result).toContainText("Today's largest holders of PEPE at block 20,000,000");
    await expect(page.getByTestId("snapshot-big")).toContainText("may have been different");
    await expect(result.getByTestId("holder-row")).toHaveCount(10);
    await expect(result).toContainText("Token owner");
    await expect(page.getByTestId("snapshot-locked")).toHaveCount(0);
    expect(asked).toEqual([{ chain: "ethereum", token: TOKEN, block: "20000000" }]);
  });
});

test("visitors see the past-block list as Pro, without spending anything", async ({ page }) => {
  await page.route("**/api/v1/holder-snapshots", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ json: { ok: true, data: { snapshots: [] } } })
      : route.fulfill({
          json: { ok: true, data: { refused: "too-many", mode: "big", block: "20000000", estimate: null } },
        }),
  );
  await page.goto(`/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`);
  await page.getByLabel("A block number").check();
  await page.getByLabel("Block number", { exact: true }).fill("20000000");
  await page.getByTestId("snapshot-start").click();
  await expect(page.getByTestId("snapshot-past")).toContainText("too many transfers. Nothing was counted.");
  await expect(page.getByTestId("snapshot-leaders")).toHaveCount(0);
  await expect(page.getByTestId("snapshot-past").getByRole("link", { name: /Balances at a past block/ })).toBeVisible();
});
