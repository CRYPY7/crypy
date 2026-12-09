import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

// Older pages of activity are Pro (owner decision 2026-12-05).
test.use(asPlan("pro"));

/**
 * Portfolio activity with fixed Activity API answers (page.route): nothing is read until asked, the feeds merge
 * newest first, a move between two saved wallets shows once, older pages fill the gap, and filters work.
 */
const MAIN = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const SAVINGS = "0x28C6c06298d514Db089934071355E5743bf21d60";
const STRANGER = "0x" + "c".repeat(40);
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const now = Math.floor(Date.now() / 1000);

const transfer = (n: number, over: Record<string, unknown>) => ({
  id: `${hash(n)}:log:0`,
  chain: "ethereum",
  hash: hash(n),
  block: 1000 + n,
  time: now - (100 - n) * 3_600,
  direction: "in",
  kind: "token",
  internal: false,
  from: STRANGER,
  to: MAIN,
  asset: { address: USDC, symbol: "USDC", decimals: 6, tokenId: null },
  amount: "25000000",
  valueNowUsd: 25,
  ...over,
});
const chain = (key: string, next: number | null) => ({
  chain: key,
  source: "history",
  next,
  first: null,
  internalIncluded: true,
});
const answer = (owner: string, transfers: unknown[], chains: unknown[]) => ({
  ok: true,
  data: { owner, checkedAt: Date.now(), chains, transfers, hiddenTokens: [], next: null },
  meta: { sources: [] },
});

test("Portfolio activity merges wallets on request, shows own moves once and loads older transfers", async ({
  page,
}) => {
  const asked: string[] = [];
  await page.route("**/api/v1/address/*/portfolio*", (route) => route.fulfill({ status: 503, json: { ok: false } }));
  await page.route("**/api/v1/address/*/activity*", async (route) => {
    const url = new URL(route.request().url());
    const owner = url.pathname.split("/")[4]!;
    const cursor = url.searchParams.get("cursor");
    asked.push(`${owner.slice(0, 6)}${cursor ? `?${cursor}` : ""}`);
    if (owner === MAIN && !cursor) {
      return route.fulfill({
        json: answer(
          MAIN,
          [transfer(90, {}), transfer(80, { direction: "out", from: MAIN, to: SAVINGS, amount: "5000000" })],
          [chain("ethereum", 1079)],
        ),
      });
    }
    if (owner === MAIN && cursor === "ethereum:1079") {
      return route.fulfill({ json: answer(MAIN, [transfer(50, { amount: "1000000" })], [chain("ethereum", null)]) });
    }
    return route.fulfill({
      json: answer(
        SAVINGS,
        [
          transfer(80, { id: "other-side", to: SAVINGS, from: MAIN, amount: "5000000" }),
          transfer(60, {
            to: SAVINGS,
            chain: "bsc",
            asset: { address: null, symbol: "BNB", decimals: 18, tokenId: null },
            kind: "coin",
            amount: "2000000000000000000",
            valueNowUsd: 1200,
          }),
        ],
        [chain("ethereum", null), chain("bsc", null)],
      ),
    });
  });

  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    ([a, b]) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({
          v: 1,
          wallets: [
            { address: a, label: "Main", addedAt: 1 },
            { address: b, label: "Savings", addedAt: 2 },
          ],
        }),
      ),
    [MAIN, SAVINGS],
  );
  await page.reload();
  await page.getByRole("tab", { name: "Activity" }).click({ timeout: 60_000 });
  const section = page.getByTestId("portfolio-activity");
  await expect(section).toBeVisible({ timeout: 30_000 });
  expect(asked).toEqual([]);

  await section.getByTestId("activity-start").click();
  const rows = section.getByTestId("activity-row");
  // Main's history is read down to its move at block 1,080 (more to read below it), so anything at or before that
  // moment waits: the move itself and Savings' older BNB transfer.
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText("Received 25 USDC");
  await expect(section).toContainText("2 older transfers were read but aren't shown yet");

  await section.getByTestId("activity-older").click();
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("Moved 5 USDC");
  await expect(rows.nth(1)).toContainText("Main → Savings");
  await expect(rows.nth(2)).toContainText("Received 2 BNB");
  await expect(rows.nth(3)).toContainText("Received 1 USDC");
  await expect(section).toContainText("The whole history of every wallet was read.");
  expect(asked.sort()).toEqual(["0x28C6", "0xd8dA", "0xd8dA?ethereum:1079"]);

  await section.getByRole("button", { name: "Between my wallets" }).click();
  await expect(rows).toHaveCount(1);
  await section.getByRole("button", { name: "All", exact: true }).click();
  await section.getByLabel("All networks").selectOption("bsc");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("BNB");
});

test("Portfolio activity warns about address poisoning, explains it and can hide the attempts (F-051)", async ({
  page,
}) => {
  const FRIEND = "0x1111222233334444555566667777888899990000";
  const FAKE_FRIEND = "0x1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa0000";
  const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
  const usdt = { address: USDT, symbol: "USDT", decimals: 6, tokenId: null };
  await page.route("**/api/v1/address/*/portfolio*", (route) => route.fulfill({ status: 503, json: { ok: false } }));
  await page.route("**/api/v1/address/*/activity*", (route) =>
    route.fulfill({
      json: answer(
        MAIN,
        [
          transfer(90, {
            direction: "out",
            from: MAIN,
            to: FRIEND,
            asset: usdt,
            amount: "500000000",
            valueNowUsd: 500,
          }),
          // The scammer's zero-value transferFrom right after, to an address that starts and ends like FRIEND.
          transfer(91, { direction: "out", from: MAIN, to: FAKE_FRIEND, asset: usdt, amount: "0", valueNowUsd: 0 }),
          // A fake "USDT" from an unknown contract.
          transfer(92, {
            asset: { address: "0x" + "f1".repeat(20), symbol: "USDT", decimals: 6, tokenId: null },
            amount: "500000000",
            valueNowUsd: null,
          }),
        ],
        [chain("ethereum", null)],
      ),
    }),
  );
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }] }),
      ),
    MAIN,
  );
  await page.reload();
  await page.getByRole("tab", { name: "Activity" }).click({ timeout: 60_000 });
  const section = page.getByTestId("portfolio-activity");
  await section.getByTestId("activity-start").click();
  const rows = section.getByTestId("activity-row");
  await expect(rows).toHaveCount(3);

  const card = section.getByTestId("suspicious-card");
  await expect(card).toContainText("Suspicious transfers found: 2");
  await expect(card).toContainText("Never copy addresses from your history");
  await expect(rows.nth(0)).toContainText("Fake token · Heuristic");
  await expect(rows.nth(0)).toContainText("isn't the real USDT contract");
  await expect(rows.nth(1)).toContainText("Possible address poisoning · Heuristic");
  await expect(rows.nth(1)).toContainText("0x1111aaaaaa…aaaaaa0000 starts and ends like 0x1111222233…8899990000");
  await expect(rows.nth(2)).not.toContainText("Heuristic");

  // Hiding the attempts keeps the real payment; the choice is remembered in this browser.
  await section.getByTestId("hide-suspicious").check();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Sent 500 USDT");
  expect(await page.evaluate(() => localStorage.getItem("crypy.hideSuspicious"))).toBe("1");
});
