import { expect, test } from "@playwright/test";

/**
 * Tron step 1 with live chain data. Part B: a Tron address opens its own page with TRX, staking and resources, and
 * TRC-20 balances (USDT first); a never-activated address and a typo get their own notes.
 */
const EXCHANGE = "TV6MuMXfmLbBqPZvBHdwFsDnQeVfnmiuSi";
const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

test("a Tron address page: TRX, USDT and resources", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${EXCHANGE}`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Address", level: 1 })).toBeVisible({ timeout: 60_000 });
  const tron = main.getByTestId("tron-address");
  await expect(tron).toBeVisible();
  await expect(main.getByRole("heading", { name: "Tron", level: 2 })).toBeVisible();
  await expect(main.getByText(EXCHANGE).first()).toBeVisible();
  await expect(main.getByRole("link", { name: "View on Tronscan" })).toHaveAttribute(
    "href",
    `https://tronscan.org/#/address/${EXCHANGE}`,
  );
  // TRX first, then USDT (a link to its token page). Prices come from SunSwap v2: TRX has a dollar value.
  await expect(main.locator("tbody tr").first()).toContainText("TRX");
  await expect(main.locator("tbody tr").first()).toContainText("$");
  await expect(main).toContainText("Value on Tron");
  await expect(main.getByRole("link", { name: "USDT", exact: true }).first()).toHaveAttribute(
    "href",
    `/en/token/tron/${USDT}`,
  );
  const resources = main.getByTestId("tron-resources");
  await expect(resources.getByRole("heading", { name: "Staking and resources" })).toBeVisible();
  await expect(resources).toContainText("Energy");
  await expect(resources).toContainText("Bandwidth");
  await expect(main).toContainText("Read directly from the Tron blockchain.");
  await expect(main).not.toContainText(/\bsafe\b/i);
});

test("a never-activated Tron address and a typo", async ({ page }) => {
  test.setTimeout(90_000);
  // 20 bytes of 0x13, written the Tron way: no one has ever sent anything there.
  await page.goto("/en/address/TBi4h2LqAyYhXDr3Pmz8BsB9osCg8BWQ7t");
  await expect(page.locator("#main")).toContainText("Tron hasn't activated this address yet", { timeout: 60_000 });
  await expect(page.getByTestId("tron-resources")).toHaveCount(0);

  await page.goto(`/en/address/${EXCHANGE.slice(0, -1)}j`);
  await expect(page.locator("#main")).toContainText("This Tron address has a typo");
});

test("the Tron address page in Russian", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/ru/address/${EXCHANGE}`);
  await expect(page.getByTestId("tron-resources").getByRole("heading", { name: "Стейкинг и ресурсы" })).toBeVisible({
    timeout: 60_000,
  });
});

/** Part C: a confirmed contract call (2026-12-08) that moved USDT. */
const TX = "1b831cd9ae122bd3ec3d86d3f208510cd67504b129e725bd07a6918f1570b009";

test("a Tron transaction page: kind, result, cost and USDT transfers", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/tx/${TX}?chain=tron`);
  const main = page.locator("#main");
  const tron = main.getByTestId("tron-tx");
  await expect(tron).toBeVisible({ timeout: 60_000 });
  await expect(main.getByRole("heading", { name: "Contract call", level: 1 })).toBeVisible();
  await expect(main.getByTestId("tron-tx-status")).toHaveText("Success");
  await expect(main.getByText(TX).first()).toBeVisible();
  await expect(main.getByRole("link", { name: "View on Tronscan" })).toHaveAttribute(
    "href",
    `https://tronscan.org/#/transaction/${TX}`,
  );
  const transfers = main.getByTestId("tron-tx-transfers");
  await expect(transfers.getByRole("link", { name: "USDT", exact: true }).first()).toHaveAttribute(
    "href",
    `/en/token/tron/${USDT}`,
  );
  const cost = main.getByTestId("tron-tx-cost");
  await expect(cost).toContainText("Energy used");
  await expect(cost).toContainText("783,679");
  await expect(main).not.toContainText(/\bsafe\b/i);

  // A hash Tron doesn't know, and the same page in Turkish.
  await page.goto(`/en/tx/${"ab".repeat(32)}?chain=tron`);
  await expect(main).toContainText("We couldn't find this transaction on Tron", { timeout: 60_000 });
  await page.goto(`/tr/tx/${TX}?chain=tron`);
  await expect(page.getByTestId("tron-tx-cost").getByRole("heading", { name: "Maliyet" })).toBeVisible({
    timeout: 60_000,
  });
});

test("a basic Tron token page: facts, price, and no security verdict", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/token/tron/${USDT}`);
  const main = page.locator("#main");
  await expect(main.getByTestId("tron-token")).toBeVisible({ timeout: 60_000 });
  await expect(main.getByRole("heading", { level: 1 })).toContainText("USDT");
  await expect(main.getByTestId("tron-token-price")).toContainText("$1.00");
  await expect(main.getByTestId("tron-token-no-checks")).toBeVisible();
  await expect(main).toContainText("Total supply");
  await expect(main.getByRole("link", { name: "View on Tronscan" })).toHaveAttribute(
    "href",
    `https://tronscan.org/#/token20/${USDT}`,
  );
  await expect(main).not.toContainText(/\bsafe\b/i);

  // A wallet isn't a token; Tron has no market tab yet; the same page in Chinese.
  await page.goto(`/en/token/tron/${EXCHANGE}`);
  await expect(main).toContainText("This address isn't a token contract on Tron", { timeout: 60_000 });
  // The page streams, so a missing page answers 200 with the not-found page.
  await page.goto(`/en/token/tron/${USDT}/market`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible({ timeout: 60_000 });
  await page.goto(`/zh-CN/token/tron/${USDT}`);
  await expect(page.locator("#main")).toContainText("Tron 上暂不支持代币安全检查", { timeout: 60_000 });
});

/** Part E: a wallet that approved USDT and then used the permission up (2026-12-08). */
const APPROVER = "TLkDJLCW8mr222pLGfTnMxynpUEU34iUqV";

test("Tron approvals: read-only list with its coverage, reached from the address tabs", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/en/address/${APPROVER}`);
  const tabs = page.getByRole("navigation", { name: "Address sections" });
  await expect(tabs.getByRole("link", { name: "Overview" })).toBeVisible({ timeout: 60_000 });
  // Tron has no activity tab yet: no link to a page that doesn't exist.
  await expect(tabs.getByRole("link", { name: "Activity" })).toHaveCount(0);
  await tabs.getByRole("link", { name: "Approvals" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/address/${APPROVER}/approvals$`));

  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Approvals", level: 1 })).toBeVisible({ timeout: 60_000 });
  // TronGrid (free, no key in tests) may be busy: then the page says Tron couldn't be read, never "no approvals".
  const coverage = main.getByTestId("tron-approvals-coverage");
  const unavailable = main.getByText("Tron couldn't be read right now.");
  await expect(coverage.or(unavailable)).toBeVisible({ timeout: 60_000 });
  if (await coverage.isVisible()) {
    await expect(coverage).toContainText("Searched the newest");
    await expect(main).toContainText("Removing a permission");
    await expect(main.getByRole("button", { name: /revoke/i })).toHaveCount(0);
  }
  await expect(main).not.toContainText(/\bsafe\b/i);
});

test("the search box finds Tron addresses, tokens and transactions", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/en", { waitUntil: "networkidle" });
  const search = page.locator("main form[role=search]");
  const scan = async (value: string) => {
    await search.locator("input").fill(value);
    await search.getByRole("button", { name: "Scan", exact: true }).click();
  };

  await scan(EXCHANGE);
  await expect(page).toHaveURL(new RegExp(`/en/address/${EXCHANGE}$`), { timeout: 60_000 });
  await expect(page.getByTestId("tron-address")).toBeVisible({ timeout: 60_000 });

  // A Tron transaction id (64 hex, no 0x) opens its page, which finds the chain and redirects.
  await page.goto("/en", { waitUntil: "networkidle" });
  await scan(TX);
  await expect(page).toHaveURL(new RegExp(`/en/tx/${TX}[?]chain=tron$`), { timeout: 60_000 });
  await expect(page.getByTestId("tron-tx")).toBeVisible({ timeout: 60_000 });

  // A token contract opens the token page; the no-JavaScript search page does the same.
  await page.goto(`/en/search?q=${USDT}`);
  await expect(page).toHaveURL(new RegExp(`/en/token/tron/${USDT}$`), { timeout: 60_000 });

  // A typo in a Tron address: the checksum note, and no "look it up anyway" link.
  await page.goto("/en", { waitUntil: "networkidle" });
  await scan(`${EXCHANGE.slice(0, -1)}j`);
  await expect(page.locator("main")).toContainText("doesn't match its checksum", { timeout: 60_000 });
});
