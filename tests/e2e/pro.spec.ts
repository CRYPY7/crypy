import { expect, test } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installSigningWallet } from "./signing-wallet";

/** CRYPY Pro (X-26): prices and limits from lib/plans/plans.ts, wallet sign-in, an exact quote to the treasury. */
const TREASURY = "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb";

test("the Pro page shows prices, what's always free, and each plan's limits", async ({ page }) => {
  await page.goto("/en/pro");
  const main = page.locator("#main");
  await expect(
    main.getByRole("heading", { name: "Every network, full details, no daily cap.", level: 1 }),
  ).toBeVisible();
  // Yearly is shown first; the switch shows the monthly price.
  const pro = main.getByTestId("pro-card");
  await expect(pro).toContainText("$49");
  await expect(pro).toContainText("$4.08 a month, paid yearly");
  await main.getByRole("button", { name: "Monthly" }).click();
  await expect(pro).toContainText("$6");
  await expect(main.getByRole("heading", { name: "Always free, for everyone" })).toBeVisible();
  const table = main.getByRole("table");
  const row = (name: string) => table.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("Wallets per scan on CRYPY's servers")).toContainText(/20\s*50\s*10,000/);
  // Owner decision 2026-12-05: a daily allowance of deep checks, and free networks.
  await expect(row("Deep checks a day (address, transaction and token pages)")).toContainText(/5\s*15\s*Unlimited/);
  await expect(row("Networks")).toContainText(/Ethereum, BNB Chain\s*Ethereum, BNB Chain \+ 1 more\s*All 8/);
  // "Get Pro" on the card picks the plan in the checkout below.
  await pro.getByRole("button", { name: "Get Pro" }).click();
  await expect(main.getByRole("radio", { name: /Pro, 1 month/ })).toBeChecked();
  // The plan and the one-time purchases are two separate choices in the checkout (owner request 2026-12-10).
  const summary = main.getByTestId("pro-summary");
  await expect(summary).toContainText("Plan, no automatic renewal");
  await expect(main.getByRole("radio", { name: /Full|statement|credits/ })).toHaveCount(0);
  await expect(main.getByTestId("one-time-credits")).toContainText("Pro scans up to 10,000 wallets");
  await main.getByTestId("one-time-credits").getByRole("button", { name: "Buy scan credits" }).click();
  await expect(main.getByRole("button", { name: /^One-time purchase/ })).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("radio", { name: /Scan credits/ })).toBeChecked();
  await expect(main.getByRole("radio", { name: /Pro, 1/ })).toHaveCount(0);
  await expect(summary).toContainText("One-time purchase");
  await main.getByRole("button", { name: /^CRYPY Pro plan/ }).click();
  await expect(main.getByRole("radio", { name: /Pro, 1 year/ })).toBeChecked();
  await expect(row("Watchlist and alerts")).toContainText(/Sign in\s*1\s*50/);
  // Batch revoke is built (X-27): a real Pro feature, no "Coming soon" anywhere.
  await expect(row("Batch revokes without a fee")).toBeVisible();
  await expect(pro).toContainText("Batch revokes at no fee");
  await expect(main.getByTestId("one-time-revoke")).toContainText("$1");
  await expect(main.getByTestId("one-time-revoke")).toContainText("Free with Pro");
  await expect(main.getByText("Coming soon")).toHaveCount(0);
  // Signed out: the purchase starts with a wallet sign-in, nothing else.
  await expect(main.getByTestId("pro-signin").getByRole("button", { name: "Connect and sign in" })).toBeVisible();
  // Linked from every page.
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "CRYPY Pro" })).toHaveAttribute(
    "href",
    "/en/pro",
  );
});

test("payments need a session and refuse other sites", async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const data = { product: "pro-month", chain: "bsc", coin: "usdt" };
  expect((await request.post("/api/v1/payments", { headers: { origin }, data })).status()).toBe(401);
  expect((await request.get("/api/v1/payments")).status()).toBe(401);
  const plan = await (await request.get("/api/v1/plan")).json();
  expect(plan.data).toMatchObject({ tier: "visitor", signedIn: false });
});

test("signed in: an exact quote to CRYPY's wallet; nothing is sent when the wallet can't switch network", async ({
  page,
}) => {
  const account = privateKeyToAccount(generatePrivateKey());
  await page.exposeFunction("__testSign", (raw: string) =>
    account.signMessage({ message: { raw: raw as `0x${string}` } }),
  );
  await page.addInitScript(installSigningWallet, account.address);
  await page.goto("/en/pro");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "Connect and sign in" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(main.getByTestId("pro-plan")).toContainText("Your plan: Free account", { timeout: 30_000 });

  await main.getByRole("radio", { name: /Pro, 1 year/ }).check();
  await main.getByRole("radio", { name: "BNB Chain" }).check({ force: true });
  await main.getByRole("radio", { name: "USDT" }).check({ force: true });
  await expect(main.getByTestId("pro-summary")).toContainText("$49");
  await main.getByRole("button", { name: "Get the exact amount" }).click();
  const quote = main.getByTestId("pro-quote");
  await expect(quote).toContainText("Send 49 USDT on BNB Chain");
  await expect(quote).toContainText(TREASURY);
  await expect(quote).toContainText(/valid for 1[45] more minutes/);

  // The test wallet can't switch networks: the payment stops there, and no transaction was asked for.
  await quote.getByRole("button", { name: "Pay from my wallet" }).click();
  await expect(main.getByRole("alert")).toContainText(/couldn't switch|couldn't send|cancelled/);
  const methods = await page.evaluate(() =>
    (window as unknown as { __walletRequests: { method: string }[] }).__walletRequests.map((r) => r.method),
  );
  expect(methods).not.toContain("eth_sendTransaction");

  // Nothing was paid, so the history has no payment (an open quote is not a payment).
  const list = await page.evaluate(async () => (await fetch("/api/v1/payments")).json());
  expect(list.data.payments).toEqual([]);
  await expect(main.getByText("No payments yet.")).toBeVisible();
});

test("Plan and usage: sign-in first, then the plan, credits, today's free scans and empty history", async ({
  page,
}) => {
  await page.goto("/en/account");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Plan and usage", level: 1 })).toBeVisible();
  await expect(main.getByTestId("account-signin")).toBeVisible();
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  expect(robots).toContain("noindex");

  const account = privateKeyToAccount(generatePrivateKey());
  await page.exposeFunction("__testSign", (raw: string) =>
    account.signMessage({ message: { raw: raw as `0x${string}` } }),
  );
  await page.addInitScript(installSigningWallet, account.address);
  await page.reload();
  await main.getByRole("button", { name: "Connect and sign in" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(main.getByTestId("account-plan")).toContainText("Free plan", { timeout: 30_000 });
  await expect(main.getByTestId("account-credits")).toContainText("0");
  // Real counters from the server: nothing used yet today.
  await expect(main.getByTestId("today-serverScans")).toContainText(/0\s*\/\s*3/);
  await expect(main.getByTestId("today-pastReads")).toContainText("Pro only");
  await expect(main.getByTestId("account-connections")).toContainText("Telegram");
  await expect(main.getByText("Nothing yet. Your server scans will be listed here.")).toBeVisible();
  await expect(main.getByText("No payments yet.")).toBeVisible();

  // The wallet menu shows the plan and links here.
  await page.getByRole("button", { name: new RegExp(account.address.slice(2, 6), "i") }).click();
  await expect(page.getByTestId("wallet-plan")).toContainText("Free");
  await expect(page.getByTestId("wallet-plan")).toHaveAttribute("href", "/en/account");
});

test("hardware wallets page: makers' stores in new tabs, safety steps, an honest note about links", async ({
  page,
}) => {
  await page.goto("/en/hardware-wallets");
  await expect(page.getByRole("heading", { level: 1, name: "Hardware wallets" })).toBeVisible();
  const wallets = page.getByTestId("hardware-wallet");
  await expect(wallets).toHaveCount(5);
  // Alphabetical, so the order says nothing about commissions.
  await expect(wallets.locator("h3")).toHaveText(["BitBox", "Keystone", "Ledger", "Tangem", "Trezor"]);
  for (const link of await wallets.getByRole("link").all()) {
    expect(await link.getAttribute("href")).toMatch(/^https:\/\//);
    expect(await link.getAttribute("target")).toBe("_blank");
    expect(await link.getAttribute("rel")).toContain("noopener");
  }
  await expect(page.getByTestId("affiliate-disclosure")).toBeVisible();
  await expect(page.getByText(/Nobody will ever need your recovery phrase/)).toBeVisible();
  await expect(page.getByText(/\$\d/)).toHaveCount(0);
  // Linked from every page's footer.
  await page.goto("/en/tools");
  await page.getByRole("contentinfo").getByRole("link", { name: "Hardware wallets" }).click();
  await expect(page).toHaveURL(/\/en\/hardware-wallets$/);
});

test("Pay with no wallet connected opens the wallet window; disconnecting also signs out", async ({ page }) => {
  const account = privateKeyToAccount(generatePrivateKey());
  const short = `${account.address.slice(0, 6)}…${account.address.slice(-4)}`;
  await page.exposeFunction("__testSign", (raw: string) =>
    account.signMessage({ message: { raw: raw as `0x${string}` } }),
  );
  await page.addInitScript(installSigningWallet, account.address);
  await page.goto("/en/pro");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "Connect and sign in" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(main.getByTestId("pro-plan")).toContainText("Your plan: Free account", { timeout: 30_000 });

  // Still signed in, but the wallet is no longer connected (a new visit where the wallet didn't reconnect).
  await page.evaluate(() => {
    localStorage.removeItem("__walletApproved");
    localStorage.removeItem("crypy.wallet.used");
  });
  await page.reload();
  await expect(main.getByTestId("pro-plan")).toContainText("Your plan: Free account", { timeout: 30_000 });
  await main.getByRole("button", { name: "Get the exact amount" }).click();
  const quote = main.getByTestId("pro-quote");
  await quote.getByRole("button", { name: "Pay from my wallet" }).click();
  // The wallet window opens and the page says which wallet to connect; nothing is sent.
  await expect(page.getByRole("dialog", { name: "Connect a wallet" })).toBeVisible();
  await expect(quote.getByTestId("pay-info")).toContainText(
    `Connect the wallet you signed in with (${short.toLowerCase()})`,
  );
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(quote.getByTestId("pay-info")).toContainText("Wallet connected.");
  const methods = await page.evaluate(() =>
    (window as unknown as { __walletRequests: { method: string }[] }).__walletRequests.map((r) => r.method),
  );
  expect(methods).not.toContain("eth_sendTransaction");

  // Disconnecting from the header also signs out of the account.
  await page
    .getByRole("banner")
    .getByRole("button", { name: new RegExp(short, "i") })
    .click();
  await expect(page.getByText(/also be signed out of your CRYPY account/)).toBeVisible();
  await page.getByRole("button", { name: "Disconnect and sign out" }).click();
  await expect(main.getByTestId("pro-signin")).toBeVisible({ timeout: 30_000 });
  const plan = await page.evaluate(async () => (await fetch("/api/v1/plan")).json());
  expect(plan.data.signedIn).toBe(false);
});
