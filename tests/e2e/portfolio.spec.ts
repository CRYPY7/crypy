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
