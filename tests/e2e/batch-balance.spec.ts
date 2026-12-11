import { type TestInfo, expect, test } from "@playwright/test";

/** Batch Balance Scanner (live data from Ethereum and BNB Chain nodes). */
const BINANCE_8 = "0xF977814e90dA44bFA03b6295A0616a897441aceC";
const DEAD = "0x000000000000000000000000000000000000dEaD";

/**
 * Each test is its own visitor: a visitor has 2 server scans a day (lib/plans/plans.ts), and the suite's workers would
 * otherwise share them. The address is made from the test's name, project and retry, so a rerun is a new visitor.
 */
function visitorIp(info: TestInfo) {
  let h = 7;
  for (const ch of `${info.titlePath.join("/")}|${info.project.name}|${info.retry}|${info.repeatEachIndex}`)
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `198.18.${(h >>> 8) % 256}.${(h % 254) + 1}`;
}
test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": visitorIp(info) });
});

/**
 * A test that needs Pro (exports, token discovery, more than one server scan): the test-only plan header, honoured
 * from the test address range 203.0.113.0/24 only (tests/e2e/test-plan.ts).
 */
function proHeaders(info: TestInfo) {
  const octet = (Number(visitorIp(info).split(".")[3]) % 200) + 20;
  return { "x-forwarded-for": `203.0.113.${octet}`, "x-crypy-test-plan": "pro" };
}

test("checks the list before scanning: duplicates merged, typos and bad lines skipped", async ({ page }) => {
  await page.goto("/en/tools/batch-balance");
  await page
    .getByRole("textbox", { name: /Address list/ })
    .fill(`${BINANCE_8},Binance 8\n${BINANCE_8.toLowerCase()}\n${BINANCE_8.replace("aceC", "acec")}\n0x1234`);
  await expect(page.getByText("1 valid")).toBeVisible();
  await expect(page.getByText("Duplicates merged: 1")).toBeVisible();
  await expect(page.getByText(/Problems: 2/)).toBeVisible();
  await expect(page.getByText(/Checksum doesn't match/)).toBeVisible();
});

test("scans both chains, each at its own block, and never sends labels", async ({ page }) => {
  const bodies: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/batch-scans")) bodies.push(r.postData() ?? "");
  });
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${BINANCE_8},Secret label\n${DEAD},Burn`);
  await page.getByRole("button", { name: /^USDT/ }).click();
  await page.getByRole("button", { name: "Scan balances" }).click();
  const status = page.getByRole("status").filter({ hasText: "Scan complete" });
  await expect(status).toBeVisible({ timeout: 45_000 });
  const text = (await status.textContent()) ?? "";
  const eth = /block ([\d,–]+) \(Ethereum\)/.exec(text)?.[1];
  const bsc = /block ([\d,–]+) \(BNB Chain\)/.exec(text)?.[1];
  expect(eth && bsc).toBeTruthy();
  expect(eth).not.toBe(bsc);
  expect(bodies.length).toBeGreaterThanOrEqual(1);
  expect(bodies.join(" ")).not.toContain("Secret label");
  // Every export (CSV, Excel, JSON) is Pro (owner decision 2026-12-05): for a visitor each one leads to /pro.
  const menu = page.getByTestId("export-menu").filter({ visible: true }).first();
  await menu.locator("summary").click();
  for (const option of ["CSV", "Excel (.xlsx)", "JSON (exact amounts)"])
    await expect(menu.getByRole("link", { name: new RegExp(`^${option.replace(/[().]/g, "\\$&")}`) })).toHaveAttribute(
      "href",
      "/en/pro",
    );
});

test("a list typed before the page's code has loaded is kept", async ({ page }) => {
  await page.route("**/_next/static/chunks/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.continue();
  });
  await page.goto("/en/tools/batch-balance", { waitUntil: "commit" });
  const box = page.getByRole("textbox", { name: /Address list/ });
  await box.fill(`${BINANCE_8},Binance 8`);
  await expect(page.getByText("1 valid")).toBeVisible({ timeout: 20_000 });
  await expect(box).toHaveValue(`${BINANCE_8},Binance 8`);
});

test("a scan runs on the server, shows each chain, and is found again after a refresh", async ({ page }) => {
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${BINANCE_8},Binance 8\n${DEAD},Burn`);
  await expect(page.getByText(/balances to read/)).toBeVisible();
  await page.getByRole("button", { name: "Scan balances" }).click();
  // Either the running panel or (for a fast scan) the finished line appears; nothing says "failed".
  const done = page.getByRole("status").filter({ hasText: "Scan complete" });
  await expect(page.getByRole("heading", { name: "Scanning 2 wallets" }).or(done)).toBeVisible({ timeout: 20_000 });
  await expect(done).toBeVisible({ timeout: 60_000 });
  await expect(done).toContainText(/cross-checked with a second node|block/);
  await expect(page.getByText("Binance 8").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/Failed/)).toHaveCount(0);
  // The scan is kept for this tab: a refresh shows the same results (labels come from this browser only).
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "Scan complete" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Binance 8").filter({ visible: true }).first()).toBeVisible();
});

test("starting a second scan while one runs offers to stop it", async ({ page, context, request, baseURL }, info) => {
  // Pro: a visitor has two server scans a day. A scan started from this address in the background, still running.
  await context.setExtraHTTPHeaders(proHeaders(info));
  const start = await request.post("/api/v1/batch-scans", {
    headers: { origin: new URL(baseURL!).origin, ...proHeaders(info) },
    data: { chains: ["ethereum", "bsc", "base", "arbitrum", "polygon"], addresses: [BINANCE_8, DEAD], tokens: {} },
  });
  test.skip(!start.ok(), "the API refused the background scan");
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${DEAD},Burn`);
  await page.getByRole("button", { name: "Scan balances" }).click();
  // The first one may already be done (fast nodes); then the new one simply runs.
  const offer = page.getByRole("button", { name: "Stop that scan" });
  const done = page.getByRole("status").filter({ hasText: "Scan complete" });
  await expect(offer.or(done)).toBeVisible({ timeout: 30_000 });
});

test("scan in my browser: a warning first, then balances read from public nodes without the server scan", async ({
  page,
}) => {
  const toServer: string[] = [];
  const toNodes: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/batch-scans")) toServer.push(r.url());
    if (/publicnode\.com|drpc\.org|bnbchain\.org|arbitrum\.io|base\.org/.test(r.url())) toNodes.push(r.url());
  });
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("radio", { name: /In my browser/ }).check();
  await expect(page.getByText("Your IP address and wallet list go to public nodes")).toBeVisible();
  // A visitor scans up to 100 wallets in the browser (lib/plans/plans.ts).
  await expect(page.getByText(/\/ 100 addresses/)).toBeVisible();
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${BINANCE_8},Binance 8\n${DEAD},Burn`);
  await page.getByRole("button", { name: "Scan balances" }).click();
  const done = page.getByRole("status").filter({ hasText: "Scan complete" });
  await expect(done).toBeVisible({ timeout: 60_000 });
  await expect(done).toContainText("scanned in your browser");
  // Prices come from CRYPY (token contracts only): Binance 8 holds coins, so the total isn't $0.
  const total = page
    .locator("div")
    .filter({ has: page.getByText("Total value", { exact: true }) })
    .last();
  await expect(total).not.toContainText("$0.00", { timeout: 20_000 });
  await expect(page.getByText("Binance 8").filter({ visible: true }).first()).toBeVisible();
  expect(toServer).toEqual([]);
  expect(toNodes.length).toBeGreaterThan(0);
});

test("when prices can't be loaded the total says so (never $0.00), and Try again loads them", async ({ page }) => {
  let failPrices = true;
  await page.route("**/api/v1/batch-prices**", async (route) => {
    if (!failPrices) return route.continue();
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, error: { code: "UPSTREAM_UNAVAILABLE" } }),
    });
  });
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("radio", { name: /In my browser/ }).check();
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${BINANCE_8},Binance 8`);
  await page.getByRole("button", { name: "Scan balances" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Scan complete" })).toBeVisible({ timeout: 90_000 });
  const total = page
    .locator("div")
    .filter({ has: page.getByText("Total value", { exact: true }) })
    .last();
  await expect(total).toContainText("Price unavailable");
  await expect(total).toContainText("Prices didn't load for");
  await expect(total).not.toContainText("$0.00");
  failPrices = false;
  await total.getByRole("button", { name: "Try again" }).click();
  await expect(total).not.toContainText("Price unavailable", { timeout: 20_000 });
  await expect(total).toContainText("$");
  await expect(total).toContainText("Priced assets only");
});

test("a list above the visitor's server limit is refused with the way to more; the browser scan still takes it", async ({
  page,
}) => {
  const list = Array.from({ length: 51 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}`).join("\n");
  await page.goto("/en/tools/batch-balance");
  // The usage meter: today's free scans and the free wallets per scan (lib/plans/plans.ts).
  const usage = page.getByTestId("scan-usage");
  await expect(usage).toContainText("Free scans today: 0 of 2 used");
  await expect(usage).toContainText("Up to 50 wallets free per scan");
  await page.getByRole("textbox", { name: /Address list/ }).fill(list);
  // On CRYPY's servers a visitor scans 50: the rest is marked, with the way to more.
  await expect(page.getByText("50 valid")).toBeVisible();
  await expect(page.getByText("1 over your limit of 50, not scanned")).toBeVisible();
  // Before scanning, the page says what the scan will use.
  await expect(page.getByTestId("scan-cost")).toHaveText("Uses 1 of today's free scans (1 left after this one).");
  await expect(page.getByRole("link", { name: "See CRYPY Pro" }).first()).toHaveAttribute("href", "/en/pro");
  // The browser mode takes up to 100.
  await page.getByRole("radio", { name: /In my browser/ }).check();
  await expect(page.getByText("51 valid")).toBeVisible();
  await expect(page.getByText(/over your limit/)).toHaveCount(0);
});

test("a list the web server refuses as too large says so, instead of 'try again'", async ({ page }) => {
  // nginx answers 413 with an HTML page when a request body is over its limit (scripts/server/nginx-site.sh).
  await page.route("**/api/v1/batch-scans", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 413, contentType: "text/html", body: "<html>413 Request Entity Too Large</html>" })
      : route.continue(),
  );
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill("0x0000000000000000000000000000000000000001");
  await page.getByRole("button", { name: "Scan balances" }).click();
  await expect(page.getByText(/larger than CRYPY's servers accept in one scan/)).toBeVisible();
  await expect(page.getByText(/^Ready — addresses: 1 · chains: \d+ · assets: 1$/)).toBeVisible();
});

test("the API refuses a list above the visitor's limit", async ({ request, baseURL }, info) => {
  const headers = { origin: new URL(baseURL!).origin, "x-forwarded-for": visitorIp(info) };
  const many = Array.from({ length: 51 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}`);
  const big = await (
    await request.post("/api/v1/batch-scans", { headers, data: { chains: ["bsc"], addresses: many } })
  ).json();
  expect(big.data).toMatchObject({ refused: "plan-limit", tier: "visitor", maxWallets: 50 });
});

test("when progress answers stop arriving, the page says so and why, and keeps trying", async ({ page }) => {
  test.setTimeout(60_000);
  // A proxy in front of CRYPY answering progress requests with a page instead of JSON (e.g. a rate-limit block).
  let blocked = 0;
  await page.route("**/api/v1/batch-scans/*", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    blocked += 1;
    return route.fulfill({ status: 429, contentType: "text/html", body: "<html>Too many requests</html>" });
  });
  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill("0x0000000000000000000000000000000000000001");
  await page.getByRole("button", { name: "Scan balances" }).click();
  await expect(page.getByRole("heading", { name: "Scanning 1 wallets" })).toBeVisible();
  await expect(page.getByTestId("scan-silent")).toContainText("(HTTP 429)", { timeout: 30_000 });
  const before = blocked;
  // Unblocked: the next answer clears the notice and the scan carries on.
  await page.unroute("**/api/v1/batch-scans/*");
  await expect(page.getByTestId("scan-silent")).toHaveCount(0, { timeout: 20_000 });
  expect(before).toBeGreaterThan(1);
});

test("after a scan: wallets that can't pay gas, ENS names and other tokens they hold", async ({
  page,
  context,
}, info) => {
  test.setTimeout(90_000);
  // Token discovery needs a sign-in or Pro (owner decision 2026-12-05).
  await context.setExtraHTTPHeaders(proHeaders(info));
  // Fixed answers for the extras (the scan itself reads live data): a fee so high no wallet can pay it, one ENS name,
  // and a token discovery run that finds one token.
  await page.route("**/api/v1/gas", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          chains: ["ethereum", "bsc", "base", "arbitrum", "polygon"].map((chain) => ({
            chain,
            speeds: { average: 1e12 },
            l1Fees: null,
          })),
          unavailable: [],
        },
      },
    }),
  );
  const ensBodies: string[] = [];
  await page.route("**/api/v1/batch-ens", (route) => {
    ensBodies.push(route.request().postData() ?? "");
    return route.fulfill({
      json: { ok: true, data: { names: { [BINANCE_8.toLowerCase()]: "binance-eight.eth" } } },
    });
  });
  const TOKEN = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8";
  const discoverBodies: unknown[] = [];
  await page.route("**/api/v1/batch-discover", (route) =>
    route.fulfill({ json: { ok: true, data: { id: "a".repeat(32), wallets: 2, chains: ["ethereum", "bsc"] } } }),
  );
  await page.route("**/api/v1/batch-discover/*", (route) => {
    const body = route.request().postDataJSON() as { action: string; chain: string; addresses?: string[] };
    discoverBodies.push(body);
    // A proxy error page on one chain: tried again, then reported for that chain while the others carry on.
    if (body.chain === "ethereum")
      return route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad gateway</html>" });
    return route.fulfill({
      json:
        body.action === "list"
          ? {
              ok: true,
              data: {
                chain: "bsc",
                wallets: body.addresses!.length,
                failed: 0,
                truncated: 0,
                tokens: [
                  {
                    address: TOKEN,
                    name: "Test Dollar",
                    symbol: "TUSD-TEST",
                    decimals: 18,
                    spam: false,
                    holders: 2,
                    total: "3000000000000000000",
                  },
                ],
              },
            }
          : { ok: true, data: { prices: { [TOKEN.toLowerCase()]: 1 } } },
    });
  });

  await page.goto("/en/tools/batch-balance");
  await page.getByRole("textbox", { name: /Address list/ }).fill(`${BINANCE_8},Hot\n${DEAD},Burn`);
  await page.getByRole("button", { name: /^USDT/ }).click();
  await page.getByRole("button", { name: "Scan balances" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Scan complete" })).toBeVisible({ timeout: 60_000 });

  await expect(page.getByTestId("gas-short")).toContainText("hold tokens but can't pay gas");
  await page.getByRole("button", { name: "Show them" }).click();
  await expect(page.getByLabel(/Only wallets that can't pay gas/)).toBeChecked();

  await page.getByRole("button", { name: "Show ENS names" }).click();
  await expect(page.getByText("ENS names: 1 found")).toBeVisible();
  await expect(
    page.locator("main").getByText("binance-eight.eth", { exact: false }).locator("visible=true").first(),
  ).toBeVisible();
  expect(JSON.parse(ensBodies[0]!).addresses).toHaveLength(2);

  const discovery = page.getByTestId("discovery");
  await discovery.getByRole("button", { name: "Find tokens" }).click();
  await expect(discovery).toContainText("TUSD-TEST", { timeout: 30_000 });
  await expect(discovery).toContainText("The wallets on this network couldn't be looked through (HTTP 502)");
  await expect(discovery).toContainText("2 of 2");
  await discovery.getByRole("button", { name: "Add to scan" }).click();
  await expect(discovery).toContainText("In the scan");
  await expect(discovery).toContainText("1 tokens added. Scan again");
  // When CRYPY's daily allowance at its token index is used up, the search stops with a clear reason.
  await page.unroute("**/api/v1/batch-discover");
  await page.route("**/api/v1/batch-discover", (route) =>
    route.fulfill({ json: { ok: true, data: { refused: "budget", resetsAt: "2026-12-05T00:00:00.000Z" } } }),
  );
  await discovery.getByRole("button", { name: "Find tokens" }).click();
  await expect(discovery.getByRole("alert")).toContainText("paused until 00:00 UTC. This search wasn't counted.");
  // Only the scanned wallets' addresses are sent, never their labels.
  expect(JSON.stringify(discoverBodies)).not.toContain("Hot");
});

test("balances at a past date are a Pro option, refused by the server for others", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/en/tools/batch-balance");
  const past = page.getByTestId("past-scan");
  await expect(past).toContainText("Balances at");
  await expect(past.getByText("Pro", { exact: true })).toBeVisible();
  await expect(past.getByRole("radio", { name: "Now" })).toBeChecked();
  await expect(past.getByRole("radio", { name: "A past date and time (UTC)" })).toBeDisabled();
  await expect(past.getByRole("radio", { name: "A block number" })).toBeDisabled();
  await expect(past.getByRole("link", { name: "See CRYPY Pro" })).toHaveAttribute("href", "/en/pro");

  const origin = new URL(baseURL!).origin;
  const answer = await request.post("/api/v1/batch-scans", {
    headers: { origin },
    data: { chains: ["ethereum"], addresses: [BINANCE_8], tokens: {}, at: { time: 1_700_000_000 } },
  });
  expect((await answer.json()).data).toEqual({ refused: "past-pro" });
});
