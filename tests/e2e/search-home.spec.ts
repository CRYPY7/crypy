import { expect, test } from "@playwright/test";

/** Header search (Ctrl/⌘+K) and the homepage sections (owner request 2026-12-09). */

test.describe("header search", () => {
  test.skip(({ isMobile }) => isMobile, "The header box is shown on wide screens; phones use the search sheet.");

  test("Ctrl+K focuses the box; synonyms find tools; arrows and Enter open one", async ({ page }) => {
    await page.goto("/en/tools/gas-tracker", { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k");
    const box = page.getByRole("banner").getByRole("combobox");
    await expect(box).toBeFocused();
    await box.fill("revoke");
    const list = page.getByRole("listbox", { name: "Search suggestions" });
    await expect(list.getByRole("option").first()).toContainText("Approval Checker");
    await box.press("ArrowDown");
    await expect(box).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/en\/tools\/approval-checker$/);

    // The search is remembered in this browser only.
    await page.getByRole("banner").getByRole("combobox").focus();
    await expect(page.getByText("Recent searches")).toBeVisible();
    await expect(page.getByRole("option", { name: "revoke" })).toBeVisible();
  });

  test("groups: Go to for an address, Tools and Learn for words, and an empty state", async ({ page }) => {
    await page.goto("/en/learn", { waitUntil: "networkidle" });
    const box = page.getByRole("banner").getByRole("combobox");
    await box.fill("0x55d398326f99059fF775485246999027B3197955");
    await expect(page.getByRole("option", { name: /Open address/ })).toBeVisible();

    await box.fill("create token");
    await expect(page.getByRole("option").first()).toContainText("Token Creator");
    await box.fill("lock");
    await expect(page.getByRole("option").first()).toContainText("Lock");

    await box.fill("honeypot");
    const list = page.getByRole("listbox", { name: "Search suggestions" });
    await expect(list.getByText("Tools", { exact: true })).toBeVisible();
    await expect(list.getByText("Learn", { exact: true })).toBeVisible();

    await box.fill("zzqqxx");
    await expect(page.getByText(/No tool or guide matches/)).toBeVisible();
    await box.press("Escape");
    await expect(box).toHaveAttribute("aria-expanded", "false");
  });

  test("shown on the homepage too, next to the big search", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByRole("banner").getByRole("search")).toBeVisible();
    await expect(page.locator("main form[role=search]")).toBeVisible();
  });
});

test("phones: the search button opens a full search sheet", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phones only.");
  await page.goto("/en/tools", { waitUntil: "networkidle" });
  await page.getByTestId("header-search-button").click();
  const input = page.getByLabel("Search CRYPY");
  await expect(input).toBeFocused();
  await input.fill("gas");
  await page
    .getByRole("option", { name: /Gas Tracker/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/tools\/gas-tracker$/);
});

test("homepage: hero, trust strip, tasks, launch, popular, all tools, plans, Learn and FAQ", async ({ page }) => {
  await page.goto("/en");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByRole("link", { name: "vitalik.eth" })).toHaveAttribute("href", "/en/search?q=vitalik.eth");
  await expect(main.getByText("Safety checks are free")).toBeVisible();
  await expect(main.getByTestId("home-tasks").getByRole("link")).toHaveCount(6);
  const launch = main.getByTestId("home-launch");
  await expect(launch.getByRole("heading", { name: "Launch a token safely" })).toBeVisible();
  await expect(launch.getByRole("link")).toHaveCount(4);
  await expect(launch).not.toContainText(/audited/i);
  await expect(main.getByTestId("home-popular").getByRole("link")).toHaveCount(8);

  const allTitle = main.getByRole("heading", { name: /^All \d+ tools$/ });
  await expect(allTitle).toBeVisible();
  // The cards' list, not the "Tools by category" links under it (task 9).
  const grid = allTitle.locator("xpath=..").locator(":scope > :not([data-testid=tools-by-category])").getByRole("list");
  await expect(grid.getByRole("listitem")).toHaveCount(12);
  await main.getByTestId("tools-show-all").click();
  expect(await grid.getByRole("listitem").count()).toBeGreaterThan(12);
  const byCategory = main.getByTestId("tools-by-category");
  await expect(byCategory.getByRole("link", { name: "Gas Tracker" })).toHaveAttribute("href", "/en/tools/gas-tracker");

  await expect(main.getByTestId("home-plans")).toContainText("Free");
  await expect(main.getByTestId("home-faq").locator("details")).toHaveCount(4);
  // Headings go down one level at a time: one h1, then h2s (h3 only inside a section).
  const levels = await main.locator("h1, h2, h3").evaluateAll((els) => els.map((e) => Number(e.tagName[1])));
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);

  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  const types = ld.flatMap((text) => [JSON.parse(text)].flat()).map((x: { "@type": string }) => x["@type"]);
  expect(types).toEqual(expect.arrayContaining(["WebSite", "Organization", "FAQPage"]));
});
