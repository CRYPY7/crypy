import { type Page, expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

/** The statement itself is checked by unit tests and live runs; here the page is driven with fixed answers. */
const PAGE = "/en/tools/wallet-statement";
const WALLET = `0x${"a1".repeat(20)}`;
const ID = "ab".repeat(16);
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: `${n}`,
  hash: hash(n),
  block: n,
  time: Date.parse("2026-11-12T10:00:00Z") / 1000,
  kind: "received",
  who: `0x${"b2".repeat(20)}`,
  name: null,
  in: "250000000000000000000",
  out: "0",
  fee: null,
  balance: "1250000000000000000000",
  usd: 250,
  zero: false,
  ...over,
});

function statement(full: boolean) {
  return {
    chain: "bsc",
    wallet: WALLET,
    token: { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", name: "Tether USD" },
    symbol: "USDT",
    decimals: 18,
    from: "2026-11-01",
    to: "2026-11-30",
    coveredTo: "2026-11-30",
    cut: false,
    fromBlock: "100",
    toBlock: "200",
    status: "matches",
    opening: "1000000000000000000000",
    closing: "1200000000000000000000",
    totalIn: "250000000000000000000",
    totalOut: "50000000000000000000",
    fees: "1000000000000000",
    feesUnread: 0,
    unexplained: "0",
    chart: [
      { day: "2026-11-01", balance: "1000000000000000000000" },
      { day: "2026-11-12", balance: "1200000000000000000000" },
    ],
    cameFrom: [{ address: `0x${"b2".repeat(20)}`, name: null, raw: "250000000000000000000" }],
    wentTo: [{ address: `0x${"c3".repeat(20)}`, name: "PancakeSwap", raw: "50000000000000000000" }],
    counts: { all: 2, received: 1, sent: 1, fees: 0, zero: 1 },
    rows: [
      row(1),
      row(2, { zero: true, in: "0" }),
      row(3, {
        kind: "sent",
        in: "0",
        out: "50000000000000000000",
        name: "PancakeSwap",
        balance: "1200000000000000000000",
      }),
    ],
    hiddenRows: full ? 0 : 41,
    daysWithoutPrice: 0,
    full,
    createdAt: "2026-12-10T10:00:00.000Z",
  };
}

const job = (over: Record<string, unknown>) => ({
  id: ID,
  status: "running",
  step: "balances",
  found: 3,
  position: null,
  problem: null,
  transactions: null,
  view: null,
  ...over,
});

/** Answers a start with `first`, then the follow-ups in order (the last one repeats). */
async function mock(page: Page, first: Record<string, unknown>, answers: Record<string, unknown>[]) {
  const asked: { body?: Record<string, unknown>; cancelled: boolean } = { cancelled: false };
  await page.route("**/api/v1/batch-balances", (r) => r.fulfill({ json: { ok: true, data: { rows: [] } } }));
  await page.route("**/api/v1/wallet-statements", (r) => {
    asked.body = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, data: first } });
  });
  let i = 0;
  await page.route(`**/api/v1/wallet-statements/${ID}`, (r) => {
    if (r.request().method() === "DELETE") {
      asked.cancelled = true;
      return r.fulfill({ json: { ok: true, data: { cancelled: true } } });
    }
    const answer = asked.cancelled ? job({ status: "cancelled" }) : answers[Math.min(i++, answers.length - 1)];
    return r.fulfill({ json: { ok: true, data: answer } });
  });
  return asked;
}

async function start(page: Page, query = "") {
  await page.goto(`${PAGE}?chain=bsc&wallet=${WALLET}${query}`);
  await page.getByRole("button", { name: "Create statement" }).click();
}

test("a visitor gets the totals, the newest rows and a clear way to the rest", async ({ page, isMobile }) => {
  const asked = await mock(page, { id: ID }, [
    job({}),
    job({}),
    job({}),
    job({ status: "done", view: statement(false) }),
  ]);
  await start(page);
  await expect(page.getByTestId("statement-progress")).toContainText("3 transfers found");
  const result = page.getByTestId("statement-result");
  await expect(result.getByRole("heading", { name: "USDT statement" })).toBeVisible();
  expect(asked.body).toMatchObject({ chain: "bsc", wallet: WALLET, single: false });
  await expect(page.getByTestId("statement-check")).toContainText("Matches the blockchain");
  await expect(page.getByTestId("statement-summary")).toContainText("1,200.00");
  const rows = page.getByTestId(isMobile ? "statement-list" : "statement-table");
  await expect(rows).toContainText("PancakeSwap");
  await expect(rows.getByRole("link")).toHaveCount(2);
  await result.getByRole("button", { name: "Show them" }).click();
  await expect(rows.getByRole("link")).toHaveCount(3);
  await result.getByRole("button", { name: "Sent 1" }).click();
  await expect(rows.getByRole("link")).toHaveCount(1);
  const locked = page.getByTestId("statement-locked");
  await expect(locked).toContainText("41 older rows");
  await expect(locked.getByRole("link", { name: /One full statement/ })).toHaveAttribute("href", /product=statement/);
  await expect(result.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Coming back to the page shows the same statement; a new one can be started.
  await page.goto(PAGE);
  await expect(page.getByTestId("statement-result")).toBeVisible();
  // "New statement" is above the result (seen at once) and below it, and keeps the wallet filled in.
  const again = page.getByRole("button", { name: "New statement" });
  await expect(again).toHaveCount(2);
  await expect(again.first()).toBeInViewport();
  await again.last().click();
  const form = page.getByTestId("statement-form");
  await expect(form.getByLabel("Wallet address")).toHaveValue(WALLET);
  await expect(form).toBeInViewport();
});

test.describe("in Karachi", () => {
  test.use({ timezoneId: "Asia/Karachi" });
  test("times follow the visitor's clock, and the link from a PDF fills in the form", async ({ page, isMobile }) => {
    const asked = await mock(page, { id: ID }, [job({ status: "done", view: statement(false) })]);
    const token = "0x55d398326f99059fF775485246999027B3197955";
    await page.goto(`${PAGE}#chain=bsc&wallet=${WALLET}&token=${token}&from=2026-11-01&to=2026-11-30`);
    await page.getByRole("button", { name: "Create statement" }).click();
    const rows = page.getByTestId(isMobile ? "statement-list" : "statement-table");
    await expect(rows).toContainText("Nov 12, 2026");
    await expect(rows).toContainText("3:00:00 PM");
    await expect(page.getByTestId("statement-zone")).toContainText("UTC+5");
    expect(asked.body).toMatchObject({ chain: "bsc", wallet: WALLET, from: "2026-11-01", to: "2026-11-30" });
    expect(String(asked.body?.token).toLowerCase()).toBe(token.toLowerCase());
  });
});

test("the form explains what is missing, and long periods need a full statement", async ({ page }) => {
  await mock(page, { refused: "daily", perDay: 1, resetsAt: "2026-12-11T00:00:00.000Z" }, []);
  await page.goto(PAGE);
  const create = page.getByRole("button", { name: "Create statement" });
  await create.click();
  await expect(page.getByText("Enter a wallet address: 0x")).toBeVisible();
  await page.getByRole("button", { name: /Last 12 months/ }).click();
  await expect(page.getByTestId("statement-needs-full")).toContainText("up to 31 days");
  await expect(create).toHaveCount(0);
  await page.getByRole("button", { name: /Last 30 days/ }).click();
  await page.getByTestId("statement-form").getByLabel("Wallet address").fill(WALLET);
  await create.click();
  await expect(page.getByText("You've used today's statements (1). New ones from 00:00 UTC.")).toBeVisible();
});

test("the plan card says what is free; a used-up day offers the next steps", async ({ page }) => {
  const answer = (over: object) => ({
    ok: true,
    data: {
      tier: "visitor",
      signedIn: false,
      address: null,
      planUntil: null,
      scanCredits: 0,
      today: { serverScans: 0, statements: 0, resetsAt: new Date(Date.now() + 5.5 * 3_600_000).toISOString() },
      ...over,
    },
  });
  let state = answer({});
  await page.route("**/api/v1/plan", (r) => r.fulfill({ json: state }));
  await page.goto(PAGE);
  const card = page.getByTestId("statement-plan");
  await expect(card).toContainText("0 of 2 statements used today");
  await expect(card).toContainText("5 statements a day with 200 rows");
  await expect(card.getByRole("link", { name: "See CRYPY Pro" })).toHaveAttribute("href", "/en/pro");
  const create = page.getByRole("button", { name: "Create statement" });
  const [cardBox, createBox] = [(await card.boundingBox())!, (await create.boundingBox())!];
  expect(cardBox.y).toBeGreaterThan(createBox.y); // Never between the form and its button.
  // Signing in starts only when the person presses it: the wallet window opens, nothing is signed.
  await card.getByRole("button", { name: "Sign in free" }).click();
  await expect(page.getByRole("dialog", { name: "Connect a wallet" })).toBeVisible();

  // Today's statement is used: the next steps take the button's place.
  const used = { serverScans: 0, statements: 2, resetsAt: new Date(Date.now() + 5.5 * 3_600_000).toISOString() };
  state = answer({ today: used });
  await page.reload();
  const limit = page.getByTestId("statement-limit-reached");
  await expect(limit).toContainText("You've used today's statements");
  await expect(limit).toContainText(/New ones in 5 h \d+ min/);
  await expect(create).toHaveCount(0);
  await expect(limit.getByRole("link", { name: /One full statement/ })).toHaveAttribute("href", /product=statement/);

  // Pro sees its own allowance and nothing to buy.
  state = answer({ tier: "pro", signedIn: true, today: used });
  await page.reload();
  await expect(card).toContainText("2 of 20 statements used today");
  await expect(card.getByRole("link")).toHaveCount(0);
  await expect(create).toBeVisible();
});

test("a running statement can be cancelled, and a problem says what to do", async ({ page }) => {
  const asked = await mock(page, { id: ID }, [job({})]);
  await start(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Cancelled. It wasn't counted.")).toBeVisible();
  expect(asked.cancelled).toBe(true);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page, { id: ID }, [job({ status: "failed", problem: "too-large", transactions: 1000 })]);
  await page.getByRole("button", { name: "Create statement" }).click();
  await expect(page.getByTestId("statement-problem")).toContainText("more than 1,000 transactions");
  await page.getByRole("button", { name: "Change the details" }).click();
  await expect(page.getByTestId("statement-form").getByLabel("Wallet address")).toHaveValue(WALLET);

  // The blockchain didn't answer: "Try again" starts the same statement at once.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page, { id: ID }, [job({ status: "failed", problem: "no-data" })]);
  await page.getByRole("button", { name: "Create statement" }).click();
  await expect(page.getByTestId("statement-problem")).toContainText("couldn't be read right now");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page, { id: ID }, [job({})]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("statement-progress")).toBeVisible();
});

test("the server refuses a bad address, an open day and another site", async ({ request, baseURL }) => {
  const ask = { chain: "bsc", wallet: WALLET, token: null, from: "2026-11-01", to: "2026-11-30" };
  const post = (data: object, origin = baseURL!) =>
    request.post("/api/v1/wallet-statements", { data, headers: { origin } });
  expect((await post({ ...ask, wallet: "0x12" })).status()).toBe(400);
  expect((await post({ ...ask, to: new Date().toISOString().slice(0, 10) })).status()).toBe(400);
  expect((await post({ ...ask, chain: "tron" })).status()).toBe(400);
  expect((await post(ask, "https://example.com")).status()).toBe(403);
  expect((await request.get(`/api/v1/wallet-statements/${"0".repeat(32)}`)).status()).toBe(404);
});

test.describe("with Pro", () => {
  test.use(asPlan("pro"));
  test("all four files download", async ({ page }) => {
    await mock(page, { id: ID }, [job({ status: "done", view: statement(true) })]);
    await start(page);
    const result = page.getByTestId("statement-result");
    for (const [name, ending] of [
      ["Download PDF", "pdf"],
      ["Excel", "xlsx"],
      ["CSV", "csv"],
      ["JSON", "json"],
    ] as const) {
      const download = page.waitForEvent("download");
      await result.getByRole("button", { name, exact: true }).click();
      expect((await download).suggestedFilename()).toBe(`crypy-statement-usdt-bsc-2026-11-01-to-2026-11-30.${ending}`);
    }
    await expect(page.getByTestId("statement-locked")).toHaveCount(0);
  });
});

test("the Pro page opens with the single statement chosen", async ({ page }) => {
  await page.goto("/en/pro?product=statement#buy");
  await expect(page.getByRole("radio", { name: /One full wallet statement/ })).toBeChecked();
  await expect(page.getByText("$2.99").first()).toBeVisible();
});
