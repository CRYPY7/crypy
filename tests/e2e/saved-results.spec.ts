import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

/**
 * Stabilization S2 (boards 60–61): when a chain fails now, the page shows its last reading with its age; with nothing
 * saved it says "not checked", never an error or "empty". The outage is simulated for this one address only
 * (CRYPY_FAULT_FILE), so other tests running at the same time aren't affected. Live data.
 */
const ADDRESS = "0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8";
const FAULTS = ".data/e2e-faults";

function setFaults(lines: string[]) {
  mkdirSync(".data", { recursive: true });
  writeFileSync(FAULTS, lines.join("\n"));
}

/**
 * A big wallet's first read can take longer than the page waits: the page then says "still reading" and reloads
 * itself. Step 1 must end with that read finished (and saved), or it finishes after the drill is set and is rightly
 * shown as a fresh reading.
 */
async function readingFinished(page: Page) {
  await expect(
    page.locator('[data-freshness="checking"], [data-freshness="not-checked"]').filter({ visible: true }),
  ).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('[data-freshness="fresh"]').filter({ visible: true }).first()).toBeVisible({
    timeout: 60_000,
  });
  // The reading is saved just after it is shown.
  await page.waitForTimeout(1_000);
}

test.describe.configure({ mode: "serial" });
test.afterEach(() => setFaults([]));
// One drill file for the whole server: the desktop run only, so two runs never change it at the same time.
test.skip(({ isMobile }) => isMobile, "desktop only (shared drill file)");

test("a chain that fails now shows its last reading with its age, and one never read says 'not checked'", async ({
  page,
}) => {
  test.setTimeout(180_000);
  setFaults([]);
  // 1. A normal visit reads Ethereum and saves it.
  await page.goto(`/en/address/${ADDRESS}?chains=ethereum`);
  await expect(page.getByRole("heading", { name: /Total value/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^Read /).first()).toBeVisible();
  await readingFinished(page);

  // 2. Ethereum and BNB Chain go down for this address (a different chain choice, so the page reads again).
  setFaults([`ethereum:${ADDRESS.toLowerCase()}`, `bsc:${ADDRESS.toLowerCase()}`]);
  await page.waitForTimeout(700);
  await page.goto(`/en/address/${ADDRESS}?chains=ethereum,bsc`);
  const saved = page.locator('[data-freshness="saved"]').filter({ visible: true });
  await expect(saved).toHaveCount(1, { timeout: 60_000 });
  await expect(saved).toContainText(/Ethereum: shown from \d+ minutes? ago/);
  await expect(saved).toContainText("Balances may have changed since.");
  await expect(saved.getByRole("button", { name: "Try again" })).toBeVisible();
  const notChecked = page.locator('[data-freshness="not-checked"]').filter({ visible: true });
  await expect(notChecked).toContainText("BNB Chain: not checked");
  await expect(notChecked).toContainText('this isn\'t "empty"');
  // The chain's card never says it holds nothing.
  await expect(page.getByText("No coins or tokens on BNB Chain.").filter({ visible: true })).toHaveCount(0);
  // Visible copies only: while a page streams, Next.js briefly keeps a hidden copy of the incoming part.
  await expect(page.getByText("Includes Ethereum from an earlier reading.").filter({ visible: true })).toHaveCount(1);
  await expect(
    page
      .getByText(/From \d+ minutes? ago/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  // No red error box on the page.
  await expect(page.getByText(/couldn't check .* right now/i)).toHaveCount(0);

  // 3. The chains are back: "Try again" reads them fresh.
  setFaults([]);
  await page.waitForTimeout(700);
  // Free public nodes can also fail for real under the full test run: press "Try again" as a visitor would until
  // the fresh reading arrives (a real failure correctly keeps showing the saved one).
  await expect(async () => {
    const notices = page.locator('[data-freshness="saved"], [data-freshness="not-checked"]').filter({ visible: true });
    const button = notices.getByRole("button", { name: "Try again" });
    if (await button.count()) await button.first().click();
    await expect(notices).toHaveCount(0, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
});

test("a slow chain shows its last reading at once, marked 'checking for changes', and the page updates itself", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const address = "0x267be1C1D684F78cb4F6a176C4911b741E4Ffdc0";
  setFaults([]);
  await page.goto(`/en/address/${address}?chains=ethereum`);
  await expect(page.getByRole("heading", { name: /Total value/ })).toBeVisible({ timeout: 60_000 });
  await readingFinished(page);

  // Ethereum now answers 4 s late for this address: the saved reading is shown at once instead of waiting.
  setFaults([`slow:ethereum:${address.toLowerCase()}`]);
  await page.waitForTimeout(700);
  await page.goto(`/en/address/${address}?chains=ethereum,bsc`);
  // BNB Chain was never read for this address, so it may say "still reading" at the same time: look at Ethereum's.
  const checking = page
    .locator('[data-freshness="checking"]')
    .filter({ visible: true, hasText: /^Ethereum: shown from/ });
  await expect(checking).toHaveCount(1, { timeout: 30_000 });
  await expect(checking).toContainText(/Ethereum: shown from \d+ minutes? ago · checking for changes…/);
  await expect(checking).toContainText("This page updates by itself.");
  await expect(page.locator('[data-freshness="saved"]').filter({ visible: true })).toHaveCount(0);

  // The page reloads itself and shows the fresh reading.
  await expect(checking).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText("Includes Ethereum from an earlier reading.").filter({ visible: true })).toHaveCount(0);
});

test("R3: a slow chain with nothing saved doesn't hold up the others: 'still reading', then it fills in", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  // A different address per screen size, so neither finds a reading saved by the other.
  const address =
    info.project.name === "desktop"
      ? "0x00000000219ab540356cBB839Cbe05303d7705Fa"
      : "0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97";
  // BNB Chain is read first: it can be slow for real on free nodes, and while every chain is still reading there is
  // no total yet to say what it leaves out. This test is about Ethereum being the only one outstanding.
  setFaults([]);
  await page.goto(`/en/address/${address}?chains=bsc`);
  await expect(page.getByRole("heading", { name: /Total value/ })).toBeVisible({ timeout: 60_000 });
  await readingFinished(page);

  // Ethereum answers 4 s late for this address; the page waits at most 3 s for a chain with no saved reading.
  setFaults([`slow:ethereum:${address.toLowerCase()}`]);
  await page.waitForTimeout(700);
  await page.goto(`/en/address/${address}?chains=ethereum,bsc`);
  // The page reloads itself as soon as a chain is ready, so the notice and the total's note are read from one snapshot.
  await expect(async () => {
    const text = await page.locator("main").innerText({ timeout: 1_000 });
    expect(text).toContain("Ethereum: still reading…");
    expect(text).toContain("It isn't empty");
    expect(text).toMatch(/Not included yet \(still reading\): [^\n]*Ethereum/);
  }).toPass({ timeout: 30_000, intervals: [100] });

  // The page reloads itself and shows Ethereum (a big wallet's full token list may take a little longer).
  await expect(page.getByText(/Ethereum: still reading/).filter({ visible: true })).toHaveCount(0, {
    timeout: 60_000,
  });
  await expect(page.getByText(/Not included yet/).filter({ visible: true })).toHaveCount(0);
  setFaults([]);
});

test.describe("crawlers on result pages (S3, B-021 follow-up)", () => {
  test("a known crawler gets the light page with no blockchain lookups", async ({ request }, info) => {
    test.skip(info.project.name !== "desktop", "one run is enough");
    const res = await request.get("/en/address/0x000000000000000000000000000000000000dEaD", {
      headers: {
        "user-agent": "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
      },
    });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("Automated clients and crawlers get no live data here.");
  });

  // 2026-12-10: programs that look like browsers but never run scripts were about 98% of result pages.
  test("a program that only downloads the page starts no lookups; a browser passes by itself", async ({
    request,
    page,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== "desktop", "one run is enough");
    const path = "/en/address/0x000000000000000000000000000000000000dEaD";
    const agent = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36" };
    const html = await (await request.get(path, { headers: agent })).text();
    expect(html).toContain("This page needs JavaScript and cookies");
    expect(html).not.toContain("Total value");
    const marked = await (await request.get(path, { headers: { ...agent, cookie: "crypy_js=1" } })).text();
    expect(marked).not.toContain("This page needs JavaScript and cookies to show live blockchain data. Please");

    // A first visit: the marker is set and the result follows without a click.
    expect(await page.context().cookies(baseURL)).toEqual([]);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toBeVisible({ timeout: 60_000 });
    expect((await page.context().cookies(baseURL)).map((c) => c.name)).toContain("crypy_js");
  });

  test("without scripts the page says what it needs", async ({ browser, baseURL }, info) => {
    test.skip(info.project.name !== "desktop", "one run is enough");
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto("/en/search?q=0x000000000000000000000000000000000000dEaD");
    expect(await page.content()).toContain("This page needs JavaScript and cookies");
    await context.close();
  });
});

test("approvals on a chain that didn't answer: 'not checked', never 'No approvals found'", async ({ page }) => {
  test.setTimeout(120_000);
  // A wallet this file never reads elsewhere, so nothing saved can stand in for the failed chain.
  const wallet = "0x28C6c06298d514Db089934071355E5743bf21d60";
  setFaults([`bsc:${wallet.toLowerCase()}`]);
  await page.waitForTimeout(700);
  await page.goto(`/en/address/${wallet}/approvals?chains=bsc`);
  const notChecked = page.locator('[data-freshness="not-checked"]').filter({ visible: true });
  await expect(notChecked).toContainText("BNB Chain: not checked", { timeout: 60_000 });
  await expect(page.getByRole("region", { name: "No approvals found" })).toHaveCount(0);
  await expect(page.getByText(/No active approvals were found/)).toHaveCount(0);
});
