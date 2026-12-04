import { expect, test } from "@playwright/test";

/**
 * Approval history on the Approvals tab, with fixed history answers (page.route): started on request, followed while
 * networks are read, then every permission with its status, timeline and filters; an active one the list above
 * doesn't show is pointed out; only the networks the page scanned are asked for; when nothing could be read, each
 * network's reason is shown instead of an empty history. The rest of the page is read live, as in approvals.spec.ts.
 */
const OWNER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const ID = "0123456789abcdef0123456789abcdef";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const ROUTER = "0x" + "3".repeat(40);
const DRAINER = "0x" + "d".repeat(40);
const NFT = "0x" + "2".repeat(40);
const tx = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const step = (n: number, s: string, amount: string) => ({
  step: s,
  tx: tx(n),
  block: n,
  time: 1_700_000_000 + n * 86_400,
  amount,
  expiration: null,
});
const row = (over: Record<string, unknown>) => ({
  chain: "ethereum",
  kind: "token",
  token: USDC,
  spender: ROUTER,
  steps: [step(1, "granted", "1000000000")],
  spends: 0,
  lastUsed: null,
  lastAmount: "1000000000",
  status: "active",
  allowanceNow: "1000000000",
  tokenSymbol: "USDC",
  tokenDecimals: 6,
  spenderName: null,
  spenderFlagged: false,
  ...over,
});

test("Approval history reads on request and shows every permission with its status and timeline", async ({ page }) => {
  test.setTimeout(120_000);
  let polls = 0;
  const started: unknown[] = [];
  await page.route("**/api/v1/approval-history", async (route) => {
    started.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } });
  });
  await page.route(`**/api/v1/approval-history/${ID}`, async (route) => {
    polls++;
    if (polls === 1) {
      return route.fulfill({
        json: {
          ok: true,
          data: {
            id: ID,
            status: "running",
            chains: [
              { chain: "ethereum", state: "running", transactions: 0, older: false, from: null, rows: [] },
              { chain: "bsc", state: "queued", transactions: 0, older: false, from: null, rows: [] },
            ],
          },
          meta: { sources: [] },
        },
      });
    }
    return route.fulfill({
      json: {
        ok: true,
        data: {
          id: ID,
          status: "done",
          chains: [
            {
              chain: "ethereum",
              state: "partial",
              transactions: 3000,
              older: true,
              from: 1_600_000_000,
              rows: [
                row({
                  spender: DRAINER,
                  spenderFlagged: true,
                  steps: [step(1, "granted", (2n ** 256n - 1n).toString())],
                  allowanceNow: (2n ** 256n - 1n).toString(),
                }),
                row({
                  steps: [step(2, "granted", "5000000"), step(3, "raised", "9000000"), step(4, "revoked", "0")],
                  status: "revoked",
                  allowanceNow: "0",
                  spends: 2,
                  lastUsed: 1_700_400_000,
                }),
                row({
                  kind: "nft-all",
                  token: NFT,
                  tokenSymbol: "PUNK",
                  tokenDecimals: null,
                  steps: [step(5, "granted", "1")],
                  status: "used-up",
                  allowanceNow: "0",
                }),
              ],
            },
            { chain: "bsc", state: "ok", transactions: 12, older: false, from: 1_650_000_000, rows: [] },
          ],
        },
        meta: { sources: [] },
      },
    });
  });

  await page.goto(`/en/address/${OWNER}/approvals?chains=bsc,ethereum`);
  const section = page.getByTestId("approval-history");
  await expect(section).toBeVisible({ timeout: 90_000 });
  await section.getByTestId("history-start").click();
  await expect(section.getByTestId("history-progress")).toContainText("Ethereum: reading transactions…");
  await expect(section.getByTestId("history-row")).toHaveCount(3, { timeout: 15_000 });
  // Only the networks the page scanned are read.
  expect(started).toHaveLength(1);
  const sent = started[0] as { address: string; chains: string[] };
  expect(sent.address).toBe(OWNER);
  expect([...sent.chains].sort()).toEqual(["bsc", "ethereum"]);

  // Active first; the drainer approval isn't in the list above (that list comes from other sources).
  const first = section.getByTestId("history-row").first();
  await expect(first).toContainText("Active");
  await expect(first).toContainText("On a drainer list");
  await expect(first).toContainText("Not in the list above");
  await expect(first).toContainText("Now: unlimited");
  await expect(section.getByTestId("history-missed")).toContainText("1 active permissions the list above doesn't show");
  // The page refreshes once so the list above reads what the history found.
  await expect(section.getByTestId("history-missed")).toContainText("Adding them to the list above");

  const revoked = section.getByTestId("history-row").filter({ hasText: "Revoked" });
  await expect(revoked).toContainText("Uses by the spender: 2");
  await revoked.getByText("Timeline (3)").click();
  await expect(revoked).toContainText("Raised");
  await expect(revoked).toContainText("9 USDC");

  await section.getByLabel("Status").selectOption("used-up");
  await expect(section.getByTestId("history-row")).toHaveCount(1);
  await expect(section.getByTestId("history-row")).toContainText("All NFTs of a collection");
  await expect(section).toContainText("Ethereum: older transactions weren't read");
  await expect(section).toContainText("BNB Chain: all 12 transactions read.");
});

test("Approval history says when nothing could be read instead of showing an empty history", async ({ page }) => {
  test.setTimeout(120_000);
  const started: unknown[] = [];
  await page.route("**/api/v1/approval-history", async (route) => {
    started.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, data: { id: ID, shared: false }, meta: { sources: [] } } });
  });
  await page.route(`**/api/v1/approval-history/${ID}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          id: ID,
          status: "done",
          chains: [
            { chain: "ethereum", state: "budget", transactions: 0, older: false, from: null, rows: [] },
            { chain: "bsc", state: "failed", transactions: 0, older: false, from: null, rows: [] },
          ],
        },
        meta: { sources: [] },
      },
    }),
  );

  await page.goto(`/en/address/${OWNER}/approvals?chains=bsc,ethereum`);
  const section = page.getByTestId("approval-history");
  await expect(section).toBeVisible({ timeout: 90_000 });
  await section.getByTestId("history-start").click();
  await expect(section.getByTestId("history-nothing-read")).toContainText(
    "Nothing could be read this time, so no history is shown.",
    { timeout: 15_000 },
  );
  const reasons = section.getByTestId("history-unread");
  await expect(reasons).toContainText("Ethereum: paused until 00:00 UTC");
  await expect(reasons).toContainText("BNB Chain: couldn't be read");
  // No zero counts, no "nothing found", no filters.
  await expect(section).not.toContainText("No permission changes were found");
  await expect(section.getByLabel("Status")).toHaveCount(0);
  await expect(section.getByTestId("history-row")).toHaveCount(0);
  // "Read again" is offered and starts a new read.
  await section.getByTestId("history-start").click();
  await expect.poll(() => started.length).toBe(2);
});
