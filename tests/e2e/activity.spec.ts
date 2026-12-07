import { expect, test } from "@playwright/test";

/** Activity tab with live chain data. With an Alchemy key: full history; without: the recent-only notice. */
const OWNER = "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3";

test("activity tab lists transfers newest first, with filters, export and an honest source note", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${OWNER}`);
  await page
    .locator("#main")
    .getByRole("navigation", { name: "Address sections" })
    .getByRole("link", { name: "Activity" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/en/address/${OWNER}/activity$`));
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Transfers" })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText(/How we got this/)).toBeVisible();
  // Visitors: the CSV export is Pro (lib/plans/plans.ts): a locked button that links to Pro.
  await expect(main.getByTestId("activity-csv-pro")).toHaveAttribute("href", "/en/pro");
  await expect(main.getByRole("button", { name: "Received" })).toBeVisible();
  // Either the full history (with a link to each transaction) or the recent-only notice.
  const history = main.getByText(/Full history isn't available right now/);
  if (!(await history.isVisible())) {
    await expect(main.getByText(/Showing/)).toBeVisible();
    // F-049: the transfers shown were checked against the drainer / scam lists; a result is always stated.
    await expect(main.getByTestId("risky-none").or(main.getByTestId("risky-contacts"))).toBeVisible();
    await expect(main.getByText(/That doesn't mean they're safe|not proof/).first()).toBeVisible();
    // F-049 follow-up: contracts it sent to are checked for unpublished code and age; when there are any, a result
    // streams in (either findings with the heuristic label or the "none found" line, never "safe").
    const contacts = main.getByTestId("contact-contracts").or(main.getByTestId("contact-contracts-none"));
    if ((await contacts.count()) > 0) await expect(contacts.first()).toContainText(/closer look|doesn't mean/);
    // F-013 / F-012: counterparties and apps used, from the transfers shown (labelled a heuristic, never a verdict).
    const parties = main.getByTestId("counterparties");
    if ((await parties.count()) > 0) {
      await expect(parties).toContainText("From recent activity");
      await expect(parties.getByRole("heading", { name: "Who this wallet deals with" })).toBeVisible();
    }
  }
  await main.getByRole("button", { name: "NFTs" }).click();
  await expect(main.getByRole("button", { name: "NFTs" })).toHaveAttribute("aria-pressed", "true");
  // F-051 follow-up: when this reading found suspicious transfers, the Overview tab repeats it from the saved reading
  // (no extra reads); when it found none, the Overview never shows the card.
  const flagged = await main.getByTestId("suspicious-card").isVisible();
  await page.goto(`/en/address/${OWNER}`);
  await expect(main.getByRole("navigation", { name: "Address sections" })).toBeVisible({ timeout: 60_000 });
  if (flagged) {
    const card = main.getByTestId("overview-suspicious");
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("link", { name: "See them on the Activity tab" })).toHaveAttribute(
      "href",
      `/en/address/${OWNER}/activity`,
    );
  }
});

test("Address Analyzer tool page opens the activity tab", async ({ page }) => {
  await page.goto("/en/tools/address-analyzer");
  await page.locator("#main").getByRole("textbox", { name: "Wallet address", exact: true }).fill(OWNER);
  await page.locator("#main").getByRole("button", { name: "Show activity" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/address/${OWNER}/activity$`));
});

test("the activity API validates its cursor", async ({ request }) => {
  const bad = await request.get(`/api/v1/address/${OWNER}/activity?cursor=;drop`);
  expect(bad.status()).toBe(400);
});
