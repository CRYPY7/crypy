import { expect, test, type Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installSigningWallet } from "./signing-wallet";

/**
 * F-225: browser notifications for watchlist alerts are opt-in per browser. Nothing is registered or asked before
 * the click. The browser's own push subscription call is stood in (it would contact the browser maker's push
 * service); CRYPY's service worker, permission handling and API are real.
 */
async function signIn(page: Page) {
  const account = privateKeyToAccount(generatePrivateKey());
  await page.exposeFunction("__testSign", async (raw: string) =>
    account.signMessage({ message: { raw: raw as `0x${string}` } }),
  );
  await page.addInitScript(installSigningWallet, account.address);
  await page.goto("/en/tools/watchlist");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "Connect wallet and sign in" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(main.getByTestId("watch-count")).toBeVisible({ timeout: 30_000 });
  return main;
}

/** A stand-in PushManager.subscribe that returns a subscription for Google's push service with valid-looking keys. */
function standInPush() {
  const p256dh = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  let current: unknown = null;
  const fake = {
    endpoint: `https://fcm.googleapis.com/fcm/send/test-${Math.random().toString(36).slice(2)}`,
    toJSON() {
      return { endpoint: this.endpoint, keys: { p256dh, auth: "BTBZMqHH6r4Tts7J_aSIgg" } };
    },
    async unsubscribe() {
      current = null;
      return true;
    },
  };
  PushManager.prototype.subscribe = async function () {
    current = fake;
    (window as unknown as { __subscribed: boolean }).__subscribed = true;
    return fake as unknown as PushSubscription;
  };
  PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
  // Headless browsers report notifications as blocked; this stands in for the browser's own permission prompt.
  let permission: NotificationPermission = "default";
  const w = window as unknown as { __asked: number };
  w.__asked = 0;
  Object.defineProperty(Notification, "permission", { get: () => permission });
  Notification.requestPermission = async () => {
    w.__asked += 1;
    permission = "granted";
    return permission;
  };
}

test("turning on notifications: asked only on the click, saved for the account, then turned off", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(standInPush);
  const main = await signIn(page);
  const block = main.getByTestId("browser-alerts");
  await expect(block.getByRole("heading", { name: "Browser notifications" })).toBeVisible({ timeout: 30_000 });
  // Nothing registered or asked before the click.
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);

  const saved = page.waitForRequest((r) => r.url().endsWith("/api/v1/alerts/push") && r.method() === "POST");
  await block.getByRole("button", { name: "Turn on in this browser" }).click();
  const body = (await saved).postDataJSON() as { endpoint: string };
  expect(body.endpoint).toMatch(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/test-/);
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(1);
  await expect(block.getByTestId("browser-alerts-on")).toBeVisible();
  await expect(block.getByTestId("browser-alerts-count")).toContainText("1", { timeout: 15_000 });
  const scripts = await page.evaluate(() =>
    navigator.serviceWorker.getRegistrations().then((r) => r.map((x) => x.active?.scriptURL ?? "")),
  );
  expect(scripts.some((url) => url.endsWith("/push-sw.js"))).toBe(true);

  const removed = page.waitForRequest((r) => r.url().endsWith("/api/v1/alerts/push") && r.method() === "DELETE");
  await block.getByRole("button", { name: "Turn off in this browser" }).click();
  await removed;
  await expect(block.getByRole("button", { name: "Turn on in this browser" })).toBeVisible();
  await expect(block.getByTestId("browser-alerts-count")).toHaveCount(0, { timeout: 15_000 });
});

test("blocked notifications are explained; the server refuses unknown push addresses", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "denied" });
  });
  const main = await signIn(page);
  await expect(main.getByTestId("browser-alerts-denied")).toContainText("blocked for this site", { timeout: 30_000 });
  const answer = await page.evaluate(async () => {
    const response = await fetch("/api/v1/alerts/push", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://evil.example/collect",
        keys: {
          p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
          auth: "BTBZMqHH6r4Tts7J_aSIgg",
        },
      }),
    });
    return response.status;
  });
  expect(answer).toBe(400);
});
