import { expect, type Page, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/**
 * Top holders for big tokens (task 8), live data: tokens with more holders than a Holder Snapshot can replay get
 * GoPlus's list with each balance read on-chain, free and without a daily snapshot. Fixed answers only where noted.
 */
test.use(asPlan("pro"));

const CAKE = "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const LDO = "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32";

async function openCard(page: Page, chain: string, token: string) {
  await page.goto(`/en/token/${chain}/${token}`);
  const card = page.getByTestId("token-top-holders");
  await expect(card).toBeVisible({ timeout: 90_000 });
  return card;
}

for (const [chain, token, name] of [
  ["bsc", CAKE, "CAKE on BNB Chain"],
  ["ethereum", USDT, "USDT on Ethereum"],
] as const) {
  test(`a big token (${name}) shows GoPlus's top holders, read on-chain, without a snapshot`, async ({ page }) => {
    test.setTimeout(150_000);
    const snapshots: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/v1/holder-snapshots")) snapshots.push(r.url());
    });
    const card = await openCard(page, chain, token);
    await expect(card.getByTestId("top-holders-start")).toHaveAttribute("data-source", "goplus");
    await expect(card.getByTestId("top-holders-cost")).toHaveText("Free: doesn't use a daily Holder Snapshot.");
    await card.getByRole("button", { name: "Show top holders" }).click();
    const list = card.getByTestId("top-holders");
    await expect(list).toBeVisible({ timeout: 60_000 });
    await expect(list).toHaveAttribute("data-source", "goplus");
    expect(await list.getByTestId("top-holder-row").count()).toBeGreaterThanOrEqual(5);
    await expect(list.getByTestId("top-holders-source")).toContainText(/source GoPlus, list updated .+ at block \d+/);
    await expect(list.getByTestId("top-holders-top10")).toContainText(/^Top \d+ hold [\d.]+%/);
    await expect(list.getByRole("link", { name: "Holders on the block explorer" })).toHaveAttribute(
      "href",
      new RegExp(`/token/${token}#balances$`),
    );
    expect(snapshots).toEqual([]);
  });
}

test("a snapshot that stops at the transfer limit switches to GoPlus's list and says nothing was counted", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const ID = "fedcba9876543210fedcba9876543210";
  await page.route("**/api/v1/holder-snapshots", (r) =>
    r.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } }),
  );
  await page.route(`**/api/v1/holder-snapshots/${ID}*`, (r) =>
    r.fulfill({
      json: { ok: true, data: { id: ID, token: LDO.toLowerCase(), status: "failed", error: "too-many", block: "1" } },
    }),
  );
  const card = await openCard(page, "ethereum", LDO);
  await expect(card.getByTestId("top-holders-start")).toHaveAttribute("data-source", "snapshot");
  await card.getByRole("button", { name: "Show top holders" }).click();
  const list = card.getByTestId("top-holders");
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(list.getByTestId("top-holders-switched")).toContainText(
    "This snapshot wasn't counted. Showing GoPlus's list of the largest holders instead.",
  );
  await expect(list).toHaveAttribute("data-source", "goplus");
});

test("when no list can be read, a calm note links to the explorer", async ({ page }) => {
  test.setTimeout(150_000);
  await page.route("**/api/v1/token-holders", (r) =>
    r.fulfill({ json: { ok: true, data: { status: "unavailable" }, meta: { sources: [] } } }),
  );
  const card = await openCard(page, "bsc", CAKE);
  await card.getByRole("button", { name: "Show top holders" }).click();
  const none = card.getByTestId("top-holders-none");
  await expect(none).toBeVisible({ timeout: 30_000 });
  await expect(none).toContainText("can't be listed here right now");
  await expect(none.getByTestId("top-holders-explorer")).toHaveAttribute(
    "href",
    `https://bscscan.com/token/${CAKE}#balances`,
  );
  // A token too big for a snapshot isn't offered one.
  await expect(none.getByText("Holder Snapshot at a chosen block")).toHaveCount(0);
});
