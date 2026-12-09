import { expect, test } from "@playwright/test";
import { localeConfigs, locales } from "../../src/i18n/locales";
import { sitemapText } from "./sitemap-urls";

/**
 * Wave 1 languages (owner decision 2026-11-23), complete since 2026-12-09 (owner decision, task 9): translated in full,
 * offered in the language menu, indexed, in the sitemap and the language links, and picked from the browser's language
 * unless the visitor chose one. Owner rule 2026-12-06: no "Beta" or "translation not checked" notice anywhere.
 */
const wave1 = locales.filter((code) => code !== "en" && localeConfigs[code].status === "complete");

test("the six wave 1 languages are complete", () => {
  expect([...wave1].sort()).toEqual(["es", "pt-BR", "ru", "tr", "vi", "zh-CN"]);
});

for (const locale of wave1) {
  test(`${locale}: translated pages, no notice, indexed and in the sitemap`, async ({ page, request }) => {
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("complementary").getByRole("note")).toHaveCount(0);
    await expect(page.getByRole("banner").getByText(/beta/i)).toHaveCount(0);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator(`link[rel="alternate"][hreflang="${locale}"]`)).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
    // The home page heading is translated, not the English fallback.
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
      "Check any wallet, token or transaction before you trust it.",
    );

    await page.goto(`/${locale}/learn/token-approvals`);
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
      "Token approvals explained, and how to revoke them",
    );
    await expect(page.getByText("This guide isn't translated yet")).toHaveCount(0);

    const sitemap = await sitemapText(request);
    expect(sitemap).toContain(`/${locale}/tools/token-security</loc>`);
  });

  test(`${locale}: listed with the other languages`, async ({ page }) => {
    await page.goto("/en");
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: localeConfigs[locale].nativeName, exact: true }),
    ).toHaveAttribute("href", `/${locale}`);
  });
}

test("the browser's language picks the page language, and a chosen language stays", async ({ request }) => {
  const go = (headers: Record<string, string>) => request.get("/tools", { headers, maxRedirects: 0 });
  expect((await go({ "accept-language": "pt-BR,pt;q=0.9" })).headers()["location"]).toContain("/pt-BR/tools");
  expect((await go({ "accept-language": "zh-CN,zh;q=0.9" })).headers()["location"]).toContain("/zh-CN/tools");
  expect((await go({ "accept-language": "tr" })).headers()["location"]).toContain("/tr/tools");
  // The language the visitor picked (cookie) wins over the browser's.
  const chosen = await go({ "accept-language": "ru", cookie: "NEXT_LOCALE=en" });
  expect(chosen.headers()["location"]).toContain("/en/tools");
});
