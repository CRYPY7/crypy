import { expect, test } from "@playwright/test";

/** Portfolio (M8): saved only in this browser, live balances for each wallet. */
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const BINANCE = "0x28C6c06298d514Db089934071355E5743bf21d60";

test("empty portfolio explains itself; the add dialog refuses seed phrases, bad checksums and duplicates", async ({
  page,
}) => {
  await page.goto("/en/tools/portfolio");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Track all your wallets in one place" })).toBeVisible();
  await main.getByRole("button", { name: "Add wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a wallet" });
  const address = dialog.getByLabel("Wallet address");

  await address.fill("abandon ability able about above absent absorb abstract absurd abuse access accident");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByText(/looks like a seed phrase or private key/)).toBeVisible();
  await expect(address).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("crypy.portfolio"))).toBeNull();

  await address.fill(VITALIK.replace("d8dA", "d8Da"));
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByText(/don't match its checksum/)).toBeVisible();

  await address.fill(VITALIK);
  await dialog.getByLabel("Label (optional)").fill("Main");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await main.getByRole("button", { name: "Add wallet" }).click();
  await dialog.getByLabel("Wallet address").fill(VITALIK.toLowerCase());
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByText("This wallet is already in your portfolio.")).toBeVisible();
});

test("two wallets: combined total, wallet rows, holdings, kept after reload, removable", async ({ page }) => {
  test.setTimeout(210_000);
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    ([a, b]) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({
          v: 1,
          wallets: [
            { address: a, label: "Main", addedAt: 1 },
            { address: b, label: "Exchange", addedAt: 2 },
          ],
          snapshot: null,
        }),
      ),
    [VITALIK, BINANCE],
  );
  await page.reload();
  const main = page.locator("#main");
  const rows = main.getByTestId("portfolio-wallet");
  await expect(rows).toHaveCount(2);
  await expect(main.getByText("Total value · 2 wallets")).toBeVisible();
  // Both wallets loaded: no "…" left and a dollar total.
  await expect(main.getByRole("status")).toHaveCount(0, { timeout: 120_000 });
  await expect(main.getByTestId("portfolio-total")).toHaveText(/^\$[\d,]+\.\d{2}$/);
  await expect(main.getByRole("heading", { name: "Top holdings" })).toBeVisible();
  await expect(main.getByRole("cell", { name: /^ETH/ }).first()).toBeVisible();
  await expect(main.getByText(/^Safe$/)).toHaveCount(0);
  // F-099: shown only when one holding is at least half of the live total; when shown, it's information, not advice.
  const concentrated = main.getByTestId("portfolio-concentration");
  if ((await concentrated.count()) > 0) {
    await expect(concentrated).toHaveAttribute("data-level", /^(warning|note)$/);
    await expect(concentrated.getByText(/^\d+% of this portfolio's value is in /)).toBeVisible();
    await expect(concentrated.getByText(/not investment advice/)).toBeVisible();
  }
  // The last total is kept for "since you last looked", once every wallet shows fresh numbers. Since R2 a wallet can
  // show its stored balances first and the fresh ones a few seconds later (read again quietly), so this is awaited.
  await expect
    .poll(
      () => page.evaluate(() => typeof JSON.parse(localStorage.getItem("crypy.portfolio") ?? "{}").snapshot?.totalUsd),
      { timeout: 60_000 },
    )
    .toBe("number");

  await main.getByRole("button", { name: "Remove Exchange from the portfolio" }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(main.getByTestId("portfolio-wallet")).toHaveCount(1);
  await expect(main.getByText("Main", { exact: true })).toBeVisible();
});

test("B-034: balances show at once; safety badges say 'Checking…' until their own request answers", async ({
  page,
}) => {
  test.setTimeout(150_000);
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const safetyAsked: string[] = [];
  await page.route("**/api/v1/address/*/portfolio?part=safety", async (route) => {
    safetyAsked.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }], snapshot: null }),
      ),
    VITALIK,
  );
  await page.reload();
  const main = page.locator("#main");
  const row = main.getByTestId("portfolio-wallet");
  // The total is there while the safety check is still held back.
  await expect(row.getByText(/^\$[\d,]+\.\d{2}$/)).toBeVisible({ timeout: 120_000 });
  await expect(row.getByText("Checking…")).toBeVisible();
  await expect(main.getByText("Nothing flagged")).toHaveCount(0);
  expect(safetyAsked).toHaveLength(1);
  release();
  await expect(row.getByText("Checking…")).toHaveCount(0, { timeout: 120_000 });
  await expect(main.getByText(/^Safe$/)).toHaveCount(0);
  // A complete result is remembered in this browser for 6 hours: reopening asks nothing; "Check again" does.
  const complete = await page.evaluate(() => localStorage.getItem("crypy.portfolio.safety"));
  if (complete && complete.includes("0xd8da6bf26964af9d7eed9e03e53415d37aa96045")) {
    await page.reload();
    await expect(row.getByText(/^Checked /)).toBeVisible({ timeout: 120_000 });
    expect(safetyAsked).toHaveLength(1);
    await row.getByRole("button", { name: "Check Main again" }).click();
    await expect.poll(() => safetyAsked.length).toBe(2);
  } else {
    // GoPlus didn't answer every check (free plan busy): nothing is remembered, so the next visit checks again.
    await page.reload();
    await expect.poll(() => safetyAsked.length, { timeout: 120_000 }).toBe(2);
  }
});

test("portfolio backup: restore wallets from a file into an empty portfolio (F-103)", async ({ page }) => {
  await page.goto("/en/tools/portfolio");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Track all your wallets in one place" })).toBeVisible();
  const input = main.getByTestId("portfolio-backup").locator('input[type="file"]');
  await input.setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
  await expect(main.getByText("This file isn't a CRYPY portfolio backup.")).toBeVisible();
  const backup = { kind: "crypy-portfolio", v: 1, wallets: [{ address: VITALIK, label: "From file", addedAt: 1 }] };
  await input.setInputFiles({
    name: "crypy-portfolio.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(main.getByText("From file").first()).toBeVisible({ timeout: 30_000 });
  const saved = await page.evaluate(() => localStorage.getItem("crypy.portfolio"));
  expect(saved).toContain(VITALIK);
});

test("manual entries are labelled as entered by you and never change the on-chain total (F-090)", async ({ page }) => {
  await page.goto("/en/tools/portfolio");
  const manual = page.getByTestId("manual-entries");
  await expect(manual.getByRole("heading", { name: /Entered by you/ })).toBeVisible();
  await manual.getByRole("button", { name: "Add an entry" }).click();
  await manual.getByLabel("Where (e.g. an exchange)").fill("abandon ".repeat(11) + "about");
  await manual.getByLabel("Asset (e.g. BTC)").fill("btc");
  await manual.getByLabel("Amount").fill("0.5");
  await manual.getByRole("button", { name: "Save entry" }).click();
  await expect(manual.getByText(/looks like a private key or recovery phrase/)).toBeVisible();
  await manual.getByLabel("Where (e.g. an exchange)").fill("My exchange");
  await manual.getByLabel("Value in USD (optional)").fill("30000");
  await manual.getByRole("button", { name: "Save entry" }).click();
  await expect(manual.getByText("0.5 BTC")).toBeVisible();
  await expect(manual.getByText("entered by you", { exact: true })).toBeVisible();
  await expect(manual.getByTestId("manual-total")).toHaveText("Total of the values you entered: $30,000.00.");
  // Kept under its own key; the wallets list stays empty.
  expect(await page.evaluate(() => localStorage.getItem("crypy.portfolio"))).toBeNull();
  await manual.getByRole("button", { name: "Remove My exchange BTC" }).click();
  await expect(manual.getByText("0.5 BTC")).toHaveCount(0);
});

// F-095 with fixed answers: "Value over time" asks only on a click, sends the held tokens, adds the networks up and
// shows the 7-day preview; 30 days and a year are Pro (locked links for visitors).
test("Portfolio history: the 7-day preview from fixed answers; longer periods are Pro", async ({ page }) => {
  const CAKE = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
  const chainHoldings = (chain: string, native: string) => ({
    chain,
    coverage: "full",
    visible: [
      {
        chain,
        kind: "native",
        symbol: native,
        name: native,
        amount: { raw: "1000000000000000000", decimals: 18 },
        priceUsd: 600,
        valueUsd: 600,
      },
      ...(chain === "bsc"
        ? [
            {
              chain,
              kind: "token",
              address: CAKE,
              symbol: "CAKE",
              name: "PancakeSwap",
              amount: { raw: "100000000000000000000", decimals: 18 },
              priceUsd: 2,
              valueUsd: 200,
            },
          ]
        : []),
    ],
    hidden: [],
    unpricedCount: 0,
    totalUsd: chain === "bsc" ? 800 : 600,
  });
  await page.route("**/api/v1/address/*/portfolio*", (route) =>
    route.fulfill({
      json: route.request().url().includes("part=safety")
        ? {
            ok: true,
            data: { approvals: { attention: 0, chains: [] }, flagged: { tokens: [] } },
            meta: { sources: [] },
          }
        : {
            ok: true,
            data: {
              overview: {
                chains: [chainHoldings("ethereum", "ETH"), chainHoldings("bsc", "BNB")],
                unavailable: [],
                pricesAvailable: true,
              },
            },
            meta: { sources: [] },
          },
    }),
  );
  const asked: { chain: string; range: string; tokens: { address: string }[] }[] = [];
  const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
  await page.route("**/api/v1/address/*/history", async (route) => {
    const body = route.request().postDataJSON() as { chain: string; range: string; tokens: { address: string }[] };
    asked.push(body);
    const base = body.chain === "bsc" ? 700 : 500;
    await route.fulfill({
      json: {
        ok: true,
        data: {
          status: "ok",
          range: body.range,
          chain: body.chain,
          points: days.map((day, i) => ({ day, usd: base + i * 10, unpriced: 0 })),
          parts: [{ token: "native", usd: base + 60 }],
          partial: false,
          pending: false,
        },
        meta: { sources: [] },
      },
    });
  });
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }], snapshot: null }),
      ),
    VITALIK,
  );
  await page.reload();
  const history = page.locator("#main").getByTestId("portfolio-history");
  await expect(history.getByRole("heading", { name: "Value over time" })).toBeVisible({ timeout: 60_000 });
  await expect(history.getByTestId("history-locked-30d")).toHaveAttribute("href", "/en/pro");
  await expect(history.getByTestId("history-locked-1y")).toHaveAttribute("href", "/en/pro");
  await expect(history).toContainText("Free plans see the last 7 days");
  expect(asked).toHaveLength(0);
  await history.getByRole("button", { name: "7 days" }).click();
  // Two networks: $760 + $560 on the last day; +$120 over the week.
  await expect(history.getByTestId("history-last")).toHaveText("$1,320.00", { timeout: 15_000 });
  await expect(history).toContainText("+$120.00 (+10%)");
  await expect(history.getByTestId("history-chart")).toBeVisible();
  await expect(history.getByTestId("history-chains")).toContainText("BNB Chain");
  await expect(history.getByTestId("history-tokens")).toContainText("BNB");
  expect(asked.map((a) => a.chain).sort()).toEqual(["bsc", "ethereum"]);
  expect(asked.find((a) => a.chain === "bsc")!.tokens.map((t) => t.address)).toEqual([CAKE]);
  expect(asked.every((a) => a.range === "7d")).toBe(true);
});

// F-240: buy prices from a CSV file, read in the browser only, shown as "vs. your buy" next to the holdings.
test("buy prices from a CSV file: kept in this browser, compared with today's price", async ({ page }) => {
  const native = (chain: string, symbol: string) => ({
    chain,
    coverage: "full",
    visible: [
      {
        chain,
        kind: "native",
        symbol,
        name: symbol,
        amount: { raw: "1000000000000000000", decimals: 18 },
        priceUsd: 600,
        valueUsd: 600,
      },
    ],
    hidden: [],
    unpricedCount: 0,
    totalUsd: 600,
  });
  await page.route("**/api/v1/address/*/portfolio*", (route) =>
    route.fulfill({
      json: route.request().url().includes("part=safety")
        ? {
            ok: true,
            data: { approvals: { attention: 0, chains: [] }, flagged: { tokens: [] } },
            meta: { sources: [] },
          }
        : {
            ok: true,
            data: {
              overview: {
                chains: [native("ethereum", "ETH"), native("bsc", "BNB")],
                unavailable: [],
                pricesAvailable: true,
              },
            },
            meta: { sources: [] },
          },
    }),
  );
  await page.goto("/en/tools/portfolio");
  await page.evaluate(
    (a) =>
      localStorage.setItem(
        "crypy.portfolio",
        JSON.stringify({ v: 1, wallets: [{ address: a, label: "Main", addedAt: 1 }], snapshot: null }),
      ),
    VITALIK,
  );
  await page.reload();
  const panel = page.locator("#main").getByTestId("buy-prices");
  await expect(panel.getByRole("heading", { name: "Your buy prices" })).toBeVisible({ timeout: 60_000 });
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && !r.url().includes("/portfolio")) uploads.push(r.url());
  });
  await panel.getByTestId("buy-file").setInputFiles({
    name: "trades.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Date(UTC),Pair,Side,Price,Executed,Amount,Fee",
        "2026-01-02 10:00:00,ETHUSDT,BUY,400,1ETH,400USDT,0USDT",
        "2026-01-03 10:00:00,BNBUSDT,BUY,300,2BNB,600USDT,0USDT",
        "2026-01-04 10:00:00,BNBEUR,BUY,280,1BNB,280EUR,0EUR",
      ].join("\n"),
    ),
  });
  await expect(panel.getByTestId("buy-prices-status")).toContainText("2 trades read, for 2 coins.");
  await expect(panel.getByTestId("buy-prices-status")).toContainText("1 trades not priced in US dollars");
  await expect(panel.getByTestId("buy-prices-table")).toContainText("$400.00");
  // Held now: 1 ETH and 1 BNB at $600 each.
  const vs = page.locator("#main").getByTestId("vs-buy");
  await expect(vs).toHaveCount(2);
  await expect(vs.filter({ hasText: "+50%" })).toContainText("+$200.00");
  await expect(vs.filter({ hasText: "+100%" })).toContainText("+$300.00");
  expect(await page.evaluate(() => localStorage.getItem("crypy.portfolio.buyPrices"))).toContain('"asset":"ETH"');
  expect(uploads).toEqual([]);
  await panel.getByRole("button", { name: "Remove buy prices" }).click();
  await expect(vs).toHaveCount(0);
});
