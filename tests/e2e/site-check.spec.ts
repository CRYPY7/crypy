import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Website Safety Check result layout (owner request 2026-12-09): verdict hero, look-alike explainer, sources table. */

const LISTS = { metamask: "2026-12-08T06:03:00Z", scamsniffer: "2026-12-08T06:03:00Z" };

function mock(page: Page, data: Record<string, unknown>) {
  return page.route("**/api/v1/site-check**", (route) =>
    route.fulfill({ json: { ok: true, data, meta: { sources: [], fetchedAt: "2026-12-09T00:00:00Z" } } }),
  );
}

async function run(page: Page, host: string) {
  await page.goto("/en/tools/site-checker", { waitUntil: "networkidle" });
  await page.getByRole("textbox", { name: "Website or link" }).fill(host);
  await page.getByRole("button", { name: "Check site", exact: true }).click();
  await expect(page.getByTestId("site-verdict")).toBeVisible();
}

test("a blocklisted site: red verdict, check-my-approvals action, the source row says Listed", async ({ page }) => {
  await mock(page, {
    host: "evil-claim.xyz",
    verdict: "blocked",
    blocked: [{ source: "metamask", domain: "evil-claim.xyz" }],
    known: false,
    lookalike: null,
    signals: [],
    lists: LISTS,
    age: { status: "found", registered: "2026-12-05T00:00:00Z", days: 4 },
  });
  await run(page, "https://evil-claim.xyz/airdrop");
  const verdict = page.getByTestId("site-verdict");
  await expect(verdict).toHaveAttribute("data-tone", "critical");
  await expect(verdict).toContainText("On a phishing blocklist");
  await expect(page.getByTestId("site-action")).toHaveText("Check my approvals");
  await expect(page.getByTestId("site-action")).toHaveAttribute("href", "/en/tools/approval-checker");
  const table = page.getByTestId("site-sources");
  await expect(table.getByRole("row", { name: /MetaMask blocklist/ })).toContainText("Listed");
  await expect(table.getByRole("row", { name: /ScamSniffer scam database/ })).toContainText("Not listed");
  await expect(table.getByRole("row", { name: /Domain age/ })).toContainText("New domain");
  await expect(page.getByText("The domain was registered 4 days ago.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Google Safe Browsing" })).toHaveAttribute("target", "_blank");
  // The page link now carries the host only, so the result can be shared.
  await expect(page).toHaveURL(/\/en\/tools\/site-checker\?site=evil-claim\.xyz$/);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("a look-alike: amber verdict and the swapped letters highlighted next to the real site", async ({ page }) => {
  await mock(page, {
    host: "metamaks.io",
    verdict: "lookalike",
    blocked: [],
    known: false,
    lookalike: "metamask.io",
    signals: [],
    lists: LISTS,
    age: { status: "unknown" },
  });
  await run(page, "metamaks.io");
  await expect(page.getByTestId("site-verdict")).toHaveAttribute("data-tone", "medium");
  const explainer = page.getByTestId("site-explainer");
  await expect(explainer).toContainText("How this name copies metamask.io");
  await expect(explainer).toContainText("Two letters are swapped.");
  await expect(page.getByTestId("site-copy-name").locator("mark")).toHaveText("ks");
  await expect(explainer.getByRole("link", { name: "Open metamask.io (the real site)" })).toHaveAttribute(
    "href",
    "https://metamask.io",
  );
  await expect(page.getByTestId("site-sources").getByRole("row", { name: /Name checks/ })).toContainText("1 found");
});

test("an unknown site: neutral verdict and a way to check a token instead; a known one never says safe", async ({
  page,
}) => {
  await mock(page, {
    host: "example.com",
    verdict: "unknown",
    blocked: [],
    known: false,
    lookalike: null,
    signals: [],
    lists: LISTS,
    age: { status: "found", registered: "1995-08-14T04:00:00Z", days: 11_440 },
  });
  await run(page, "example.com");
  await expect(page.getByTestId("site-verdict")).toHaveAttribute("data-tone", "info");
  await expect(page.getByTestId("site-verdict")).toContainText("No list knows this site");
  await expect(page.getByTestId("site-action")).toHaveText("Check a token or contract instead");
  await expect(page.getByTestId("site-sources").getByRole("row", { name: /Domain age/ })).toContainText("Registered");
  await expect(page.getByTestId("site-explainer")).toHaveCount(0);

  await page.unroute("**/api/v1/site-check**");
  await mock(page, {
    host: "app.uniswap.org",
    verdict: "known",
    blocked: [],
    known: true,
    lookalike: null,
    signals: [],
    lists: LISTS,
    age: { status: "skipped" },
  });
  // A shared link runs the check by itself.
  await page.goto("/en/tools/site-checker?site=app.uniswap.org", { waitUntil: "networkidle" });
  const verdict = page.getByTestId("site-verdict");
  await expect(verdict).toContainText("Known real site");
  await expect(verdict).toHaveAttribute("data-tone", "low");
  await expect(verdict).not.toContainText(/\bsafe\b(?! promise)/i);
  await expect(page.getByTestId("site-action")).toHaveCount(0);
  await expect(page.getByTestId("site-sources").getByRole("row", { name: /list of real sites/ })).toContainText(
    "Listed as real",
  );
});
