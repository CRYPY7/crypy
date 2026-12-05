import { expect, test } from "@playwright/test";

/** F-237: the wallet approvals card is a PNG, and the Approvals tab offers sharing with it as the preview image. */
test("address share card: PNG and share links on the Approvals tab", async ({ page, request }) => {
  test.setTimeout(150_000);
  const address = "0x000000000000000000000000000000000000dEaD";
  const response = await request.get(`/api/v1/address/${address}/card`, { timeout: 120_000 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  expect((await response.body()).subarray(1, 4).toString()).toBe("PNG");

  await page.goto(`/en/address/${address}/approvals?chains=ethereum`);
  const share = page.getByTestId("share-bar");
  await expect(share).toBeVisible({ timeout: 90_000 });
  await expect(share.getByTestId("share-image")).toHaveAttribute("href", `/api/v1/address/${address}/card`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /\/api\/v1\/address\/0x0+dEaD\/card$/,
  );
});
