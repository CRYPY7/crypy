import { expect, test, type Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installSigningWallet } from "./signing-wallet";

/**
 * Bulk scan Pro (X-28): saved lists. Browser tests can't make an account Pro (the payment is checked on-chain), so
 * these cover what everyone else sees and what the server refuses; the Pro paths are unit-tested
 * (tests/unit/scan-lists.test.ts).
 */
async function signedIn(page: Page) {
  const account = privateKeyToAccount(generatePrivateKey());
  await page.exposeFunction("__testSign", (raw: string) =>
    account.signMessage({ message: { raw: raw as `0x${string}` } }),
  );
  await page.addInitScript(installSigningWallet, account.address);
  await page.goto("/en/tools/watchlist");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "Connect wallet and sign in" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(main.getByTestId("watch-count")).toBeVisible({ timeout: 30_000 });
}

test("visitors: no saving in the scanner, and the lists page asks to sign in", async ({ page }) => {
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill("0x0000000000000000000000000000000000000001");
  await expect(page.getByRole("button", { name: "Scan balances" })).toBeEnabled();
  await expect(page.getByTestId("save-list")).toHaveCount(0);
  await expect(page.getByText(/Save lists, re-scan them every week/)).toHaveCount(0);
  await page.goto("/en/account/lists");
  await expect(page.getByRole("heading", { level: 1, name: "Saved lists" })).toBeVisible();
  await expect(page.getByText("Sign in with your wallet to see your saved lists.")).toBeVisible();
  const anonymous = await page.request.get("/api/v1/scan-lists");
  expect((await anonymous.json()).error.code).toBe("UNAUTHORIZED");
});

test("signed in without Pro: the scanner and the lists page point to Pro, and the server refuses to save", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signedIn(page);
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill("0x0000000000000000000000000000000000000001");
  await expect(page.getByText(/Save lists, re-scan them every week and get alerts/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "See CRYPY Pro" }).last()).toHaveAttribute("href", "/en/pro");

  await page.goto("/en/account");
  await page.getByTestId("account-lists-link").click();
  await expect(page).toHaveURL(/\/en\/account\/lists$/);
  await expect(page.getByText("Saved lists and scheduled re-scans are part of CRYPY Pro.")).toBeVisible();
  await expect(page.getByText(/No saved lists yet/)).toBeVisible();

  const saved = await page.evaluate(async () => {
    const r = await fetch("/api/v1/scan-lists", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Mine",
        addresses: ["0x0000000000000000000000000000000000000001"],
        chains: ["bsc"],
      }),
    });
    return r.json();
  });
  expect(saved.data).toEqual({ refused: "not-pro" });
  // Another site can't save for this person.
  const other = await page.request.post("/api/v1/scan-lists", {
    headers: { origin: "https://evil.example" },
    data: { name: "x", addresses: ["0x0000000000000000000000000000000000000001"], chains: ["bsc"] },
  });
  expect(other.status()).toBe(403);
  // A list that isn't theirs (or doesn't exist) isn't found.
  await page.goto("/en/account/lists/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText(/This list wasn't found/)).toBeVisible({ timeout: 15_000 });
});

/** Server answers for a Pro member, so the Pro screens can be checked in the browser. */
const LIST_ID = "11111111-1111-4111-8111-111111111111";
const RESULT_ID = "22222222-2222-4222-8222-222222222222";
const A = "0x00000000000000000000000000000000000000A1";
const B = "0x00000000000000000000000000000000000000b2";
const USDT = "0x55d398326f99059ff775485246999027b3197955";
const list = {
  id: LIST_ID,
  name: "Team wallets",
  wallets: 2,
  chains: ["bsc"],
  tokens: { bsc: [USDT] },
  assets: [{ key: "usdt", symbol: "USDT", name: "Tether USD", chains: { bsc: { address: USDT, decimals: 18 } } }],
  schedule: "weekly",
  alerts: true,
  nextRunAt: "2030-01-08T10:00:00.000Z",
  running: false,
  lastRunAt: "2030-01-01T10:00:00.000Z",
  createdAt: "2029-12-20T10:00:00.000Z",
  last: {
    id: RESULT_ID,
    finishedAt: "2030-01-01T10:00:00.000Z",
    complete: true,
    changes: { wallets: 1, up: 1, down: 0, emptied: 0, funded: 1, unknown: 0 },
  },
};

async function asPro(page: Page) {
  await page.route("**/api/v1/plan", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          tier: "pro",
          signedIn: true,
          address: A,
          planUntil: "2031-01-01T00:00:00.000Z",
          scanCredits: 0,
          limits: {},
          today: { serverScans: 0, resetsAt: "2030-01-02T00:00:00.000Z" },
        },
      },
    }),
  );
  await page.route("**/api/v1/scan-lists**", (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === "/api/v1/scan-lists" && method === "GET")
      return route.fulfill({ json: { ok: true, data: { lists: [list] } } });
    if (url.pathname === "/api/v1/scan-lists" && method === "POST")
      return route.fulfill({
        status: 201,
        json: { ok: true, data: { list: { ...list, id: LIST_ID, name: route.request().postDataJSON().name } } },
      });
    if (url.pathname === `/api/v1/scan-lists/${LIST_ID}` && method === "GET")
      return route.fulfill({
        json: {
          ok: true,
          data: {
            list: { ...list, addresses: [A, B] },
            results: [
              {
                id: RESULT_ID,
                trigger: "scheduled",
                complete: true,
                summary: list.last.changes,
                startedAt: list.last.finishedAt,
                finishedAt: list.last.finishedAt,
              },
            ],
          },
        },
      });
    if (url.pathname.endsWith(`/results/${RESULT_ID}`))
      return route.fulfill({
        json: {
          ok: true,
          data: {
            result: {
              id: RESULT_ID,
              trigger: "scheduled",
              complete: true,
              startedAt: list.last.finishedAt,
              finishedAt: list.last.finishedAt,
              snapshot: {
                wallets: 2,
                chains: {
                  bsc: {
                    block: "100",
                    tokens: [USDT],
                    prices: { native: 600, [USDT]: 1 },
                    rows: { "1": ["500000000000000000", "2000000000000000000"] },
                    unread: [],
                  },
                },
              },
              changes: {
                summary: list.last.changes,
                changes: [{ index: 1, chain: "bsc", asset: "native", before: "0", after: "500000000000000000" }],
              },
            },
          },
        },
      });
    if (url.pathname.endsWith("/run")) return route.fulfill({ json: { ok: true, data: { queued: true } } });
    return route.fulfill({ json: { ok: true, data: { list } } });
  });
}

test("Pro (server answers stubbed): save from the scanner, see the lists, a list's changes and balances", async ({
  page,
}) => {
  await asPro(page);
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${A}\n${B}`);
  const bar = page.getByTestId("save-list");
  await bar.getByRole("button", { name: "Save this list" }).click();
  await bar.getByRole("textbox", { name: "Name" }).fill("Team wallets");
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/v1/scan-lists") && r.method() === "POST");
  await bar.getByRole("button", { name: "Save list" }).click();
  const body = (await sent).postDataJSON();
  // Addresses, chains and tokens are sent; labels never are.
  expect(body).toMatchObject({ name: "Team wallets", addresses: [A, B], schedule: "weekly", alerts: true });
  expect(JSON.stringify(body)).not.toMatch(/label/i);
  await expect(bar.getByText(/Saved as “Team wallets”/)).toBeVisible();

  await page.goto("/en/account/lists");
  const card = page.getByTestId("scan-list");
  await expect(card).toContainText("Team wallets");
  await expect(card).toContainText("Wallets changed: 1 · up: 1 · down: 0");
  await card.getByRole("button", { name: "Scan now" }).click();
  await expect(card.getByText("Queued: the scan starts within a few minutes.")).toBeVisible();

  await card.getByRole("link", { name: "Team wallets" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/account/lists/${LIST_ID}$`));
  const changes = page.getByTestId("list-changes");
  await expect(changes).toContainText("BNB");
  await expect(changes).toContainText("+0.5");
  const balances = page.getByTestId("list-balances");
  await expect(balances).toContainText("0.5 BNB");
  await expect(balances).toContainText("2 USDT");
  await expect(balances).toContainText("$302.00");
  await expect(page.getByRole("link", { name: "Load in scanner" })).toHaveAttribute(
    "href",
    `/en/tools/batch-balance?list=${LIST_ID}`,
  );
});

test("Pro (stubbed): 'Load in scanner' fills the list, chains and tokens", async ({ page }) => {
  await asPro(page);
  await page.goto(`/en/tools/batch-balance?list=${LIST_ID}`);
  await expect(page.getByRole("textbox", { name: /Address list/ })).toHaveValue(`${A}\n${B}`, { timeout: 15_000 });
  await expect(page.getByTestId("save-list")).toContainText("Loaded “Team wallets” (2 wallets).");
});
