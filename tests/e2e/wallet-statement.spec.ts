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
  await page.getByRole("button", { name: "New statement" }).click();
  await expect(page.getByTestId("statement-form")).toBeVisible();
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
