import { expect, test } from "@playwright/test";
import { sitemapText } from "./sitemap-urls";

/**
 * Token Creator and Lock launch polish: share cards as link previews, search settings that follow the mainnet switch
 * (live on BNB Chain since 2026-12-08, so the landings, the beginner guide and the launch guide are in search and in the
 * sitemap), and the fees in the structured data.
 */

test("result and lock pages carry their share card as the link preview", async ({ page }) => {
  const tx = `0x${"ab".repeat(32)}`;
  await page.goto(`/en/token-creator/done/bsc-testnet/${tx}`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    new RegExp(`/api/v1/token-creator/card[?]chain=bsc-testnet&(amp;)?tx=${tx}$`),
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
});

test("a lock page's preview is the lock card", async ({ page }) => {
  await page.goto("/en/token-lock/bsc-testnet/1");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /\/api\/v1\/token-lock\/card\?chain=bsc-testnet&(amp;)?id=1$/,
  );
});

test("the card APIs check their input", async ({ request }) => {
  expect((await request.get("/api/v1/token-creator/card?chain=bsc-testnet&tx=0x12")).status()).toBe(400);
  expect((await request.get("/api/v1/token-creator/card?chain=optimism&tx=0x" + "ab".repeat(32))).status()).toBe(400);
  expect((await request.get("/api/v1/token-lock/card?chain=bsc-testnet&id=abc")).status()).toBe(400);
});

test("the live landings are in search and the sitemap; the fees are in the structured data", async ({
  page,
  request,
}) => {
  await page.goto("/en/tools/token-creator");
  // An indexable page carries no robots tag at all (the default), so the check is that no noindex tag is there.
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  const data = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
  expect(data).toContain('"isAccessibleForFree":false');
  expect(data).toMatch(/"price":"0\.1","priceCurrency":"BNB"/);
  // Only networks with deployed factories are offers: Ethereum isn't yet.
  expect(data).not.toContain('"priceCurrency":"ETH"');

  const sitemap = await sitemapText(request);
  for (const id of ["token-creator", "token-lock", "add-liquidity"]) expect(sitemap).toContain(`/en/tools/${id}<`);
  expect(sitemap).toContain("/en/learn/create-a-token<");
  expect(sitemap).toContain("/en/token-creator/guide<");
  // The prepared launch guide is published.
  expect((await request.get("/en/learn/create-a-token")).status()).toBe(200);
});
