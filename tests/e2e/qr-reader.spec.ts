import { expect, test } from "@playwright/test";

/** F-213: the camera reader opens only on click, and says plainly when it can't run (no camera, no decoder). */
test("home search: Scan QR opens a reader that never sends images, and closes", async ({ page }) => {
  await page.goto("/en", { waitUntil: "networkidle" });
  await expect(page.getByTestId("qr-scanner")).toHaveCount(0);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") requests.push(r.url());
  });
  await page.getByTestId("qr-scan").click();
  const dialog = page.getByRole("dialog", { name: "Scan a wallet QR code" });
  await expect(dialog).toBeVisible();
  // Test browsers have no camera, and desktop Chromium on some systems has no QR decoder: either way it says so.
  await expect(
    dialog.getByText(/can't read QR codes|camera couldn't be opened|Point the camera at the QR code/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close the scanner" }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
