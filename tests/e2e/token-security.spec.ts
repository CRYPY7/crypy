import { expect, test } from "@playwright/test";
import { asPlan } from "./test-plan";

// These tests cover the full (Pro) views; the free views are covered in tests/e2e/plan-limits.spec.ts.
test.use(asPlan("pro"));

/** Token security (live data from BNB Chain, Ethereum, GoPlus and Sourcify). */
test("token page shows the security report with evidence labels and no safe verdict", async ({ page }) => {
  // The page streams many cards; under load (or cold caches) it can take more than the default 30 s.
  test.setTimeout(90_000);
  await page.goto("/en/token/bsc/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Trade test" })).toBeVisible({ timeout: 30_000 });
  await expect(main.getByText("Worked").first()).toBeVisible();
  await expect(main.getByRole("heading", { name: "What the owner can do" })).toBeVisible();
  await expect(main.getByText("Simulated").first()).toBeVisible();
  // F-053: every kind of transfer restriction is listed with its state; CAKE's sale worked in the trade test.
  const restrictions = main.getByTestId("token-restrictions");
  await expect(main.getByRole("heading", { name: "Transfer restrictions" })).toBeVisible();
  await expect(restrictions.locator(":scope > li")).toHaveCount(7);
  await expect(restrictions.getByText("The trade test bought, sent and sold without being refused.")).toBeVisible();
  await expect(restrictions.getByText(/^(Seen in test|Possible|Not found|Not checked)$/).first()).toBeVisible();
  // F-063: the owner and upgrade history streams in under the owner card and says how far back it could read (the
  // whole history with an archive node, otherwise the last blocks' events). CAKE has an owner (its MasterChef).
  const history = main.getByTestId("control-history");
  await expect(main.getByRole("heading", { name: "Owner and upgrade history" })).toBeVisible({ timeout: 60_000 });
  await expect(history).toHaveAttribute("data-coverage", /^(full|partial|recent)$/);
  await expect(history.getByText("Owner", { exact: true })).toBeVisible();
  await expect(history.getByText(/by reading the contract's state|weren't read|events were searched/)).toBeVisible();
  // F-064: CAKE is minted by its MasterChef: the mints card lists them and says who can mint.
  const mints = main.getByTestId("token-mints");
  await expect(main.getByRole("heading", { name: "New tokens minted" })).toBeVisible({ timeout: 60_000 });
  await expect(mints).toHaveAttribute("data-coverage", /^(full|more|recent)$/);
  await expect(mints.getByTestId("mint-power")).toContainText("Who can mint:");
  // F-069: who created CAKE (old-state reads; the page says so when no such node is configured).
  const deployer = main.getByTestId("token-deployer");
  await expect(main.getByRole("heading", { name: "Who created this token" })).toBeVisible({ timeout: 60_000 });
  await expect(deployer).toHaveAttribute("data-status", /^(found|no-archive)$/);
  if ((await deployer.getAttribute("data-status")) === "found") {
    await expect(deployer.getByTestId("deployer-creator").getByRole("link")).toHaveAttribute(
      "href",
      /\/en\/address\/0x/,
    );
    // CAKE is years old: its age is shown and there is no "very new" note.
    await expect(deployer.getByTestId("deployer-age")).toContainText(/\d+ days old when read/);
    await expect(deployer.getByTestId("deployer-new")).toHaveCount(0);
  }
  // F-193: CAKE's code is compared with the known honeypot templates (a heuristic; no match isn't "safe").
  const clone = main.getByTestId("token-scam-clone");
  await expect(main.getByRole("heading", { name: "Same code as known scams" })).toBeVisible({ timeout: 60_000 });
  await expect(clone).toHaveAttribute("data-status", "no-match");
  await expect(clone).toContainText(/this isn't a sign of safety|nothing was compared/);
  // F-237: share links carry the page; the card image is the token's own PNG.
  const share = main.getByTestId("share-bar");
  await expect(share.getByRole("link", { name: "Share on X" })).toHaveAttribute(
    "href",
    /^https:\/\/x\.com\/intent\/post\?/,
  );
  await expect(share.getByRole("link", { name: "Share on Telegram" })).toHaveAttribute(
    "href",
    /^https:\/\/t\.me\/share\/url\?/,
  );
  await expect(share.getByTestId("share-image")).toHaveAttribute(
    "href",
    "/api/v1/token/bsc/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82/card",
  );
  await expect(main.getByText(/never shows a token as "safe"/)).toBeVisible();
  await expect(main.getByText(/^Safe$/)).toHaveCount(0);
});

/** F-237: the card image is a real PNG made from the token's check. */
test("share card: the token's PNG", async ({ request }) => {
  test.setTimeout(90_000);
  const response = await request.get("/api/v1/token/bsc/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82/card", {
    timeout: 80_000,
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  const body = await response.body();
  expect(body.subarray(1, 4).toString()).toBe("PNG");
  expect((await request.get("/api/v1/token/bsc/0x123/card")).status()).toBe(400);
});

test("Token Security works on the newer chains: a Base token's trade test and liquidity", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/token/base/0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Trade test" })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText("Worked").first()).toBeVisible();
  await expect(main.getByRole("heading", { name: "Who holds the liquidity" })).toBeVisible();
  await expect(main.getByText(/aren't available on Base yet/)).toHaveCount(0);
  await expect(main.getByText(/^Safe$/)).toHaveCount(0);
  // The scanner offers every chain where the checks run.
  await page.goto("/en/tools/token-security");
  for (const chain of ["Base", "Arbitrum", "Polygon"])
    await expect(page.getByLabel("Chain").locator("option", { hasText: chain })).toHaveCount(1);
});

test("tool page opens the token page for the chosen chain", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/tools/token-security");
  await page.getByLabel("Token contract address").fill("0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82");
  await page.getByLabel("Chain").selectOption("bsc");
  await page.getByRole("button", { name: "Check token" }).click();
  // The link changes when the token page starts to arrive; under a full parallel test run that can take a while.
  await expect(page).toHaveURL(/\/en\/token\/bsc\/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82$/, { timeout: 60_000 });
  await page.goto("/en/tools/token-security");
  await page.getByLabel("Token contract address").fill("0x123");
  await page.getByRole("button", { name: "Check token" }).click();
  await expect(page.getByText(/Enter a token contract address/)).toBeVisible();
});

test("liquidity card: every holder with its lock or control, read on-chain (FLOKI)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/token/bsc/0xfb5B838b6cfEEdC2873aB27866079AC55363D37E");
  const card = page.locator("section", { has: page.getByRole("heading", { name: "Who holds the liquidity" }) });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card.getByText("UNCX (PancakeSwap locker)", { exact: true })).toBeVisible();
  await expect(card.getByText(/^Locked until /).first()).toBeVisible();
  // FLOKI's Safe (3 of 5) and OnlyMoons vault are found through GoPlus's list of LP holders. When GoPlus doesn't
  // answer (free-plan limits), that part must show as "Holders not found", never as safe.
  const goPlusDown = await page
    .locator("section", { has: page.getByRole("heading", { name: "Holders" }) })
    .getByText(/GoPlus didn't answer/)
    .isVisible();
  if (goPlusDown) {
    // Any mix is fine as long as what wasn't found says so (the Safe may still be found from recent LP transfers).
    await expect(card.getByText(/signers must agree to remove it|Holders not found \d/).first()).toBeVisible();
  } else {
    await expect(card.getByText(/signers must agree to remove it/)).toBeVisible();
    await expect(card.getByText("OnlyMoons vault", { exact: true })).toBeVisible();
  }
  await expect(card.getByText(/Protected: burned, or locked for more than 30 days/)).toBeVisible();
  await expect(card.getByText(/How we checked\./)).toBeVisible();
  // Closed pools open on click.
  await card.getByText(/^ApeSwap · FLOKI/).click();
  await expect(card.getByText("Holders not found").first()).toBeVisible();
});

/** F-065: top holders start on a click and reuse Holder Snapshot (fixed API answers, so no daily snapshot is used). */
test("top holders: 20 largest with labels, top-10 share without pools", async ({ page }) => {
  test.setTimeout(90_000);
  // LDO: fewer holders than a snapshot's transfer limit, so the card offers a snapshot (task 8).
  const TOKEN = "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32";
  const ID = "0123456789abcdef0123456789abcdef";
  const started: unknown[] = [];
  let polls = 0;
  const rows = Array.from({ length: 50 }, (_, i) => ({
    rank: i + 1,
    address: "0x" + (i + 1).toString(16).padStart(40, "0"),
    balance: String(1000 - i),
    share: (1000 - i) / 1_000_000,
    type: i < 2 ? "contract" : "wallet",
    label: i === 0 ? "pool" : i === 1 ? "exchange" : null,
    labelName: i === 0 ? "Uniswap v2" : i === 1 ? "Binance" : null,
    corrected: false,
  }));
  await page.route("**/api/v1/holder-snapshots", async (route) => {
    started.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, data: { id: ID, shared: true }, meta: { sources: [] } } });
  });
  await page.route(`**/api/v1/holder-snapshots/${ID}*`, async (route) => {
    polls += 1;
    if (polls === 1)
      return route.fulfill({
        json: { ok: true, data: { id: ID, token: TOKEN.toLowerCase(), status: "running", transfers: 1200 } },
      });
    return route.fulfill({
      json: {
        ok: true,
        data: {
          id: ID,
          chain: "ethereum",
          block: "21000000",
          status: "done",
          token: { address: TOKEN.toLowerCase(), name: "Lido DAO", symbol: "LDO", decimals: 18 },
          summary: {
            holders: 4321,
            held: "1",
            totalSupply: "1000000",
            top10: 0.01,
            top50: 0.05,
            corrected: 0,
            verified: 50,
          },
          rows,
        },
      },
    });
  });
  await page.goto(`/en/token/ethereum/${TOKEN}`);
  const card = page.getByTestId("token-top-holders");
  await expect(page.getByRole("heading", { name: "Top holders" })).toBeVisible({ timeout: 60_000 });
  await expect(card).toContainText("Uses one of your daily Holder Snapshots");
  await card.getByRole("button", { name: "Show top holders" }).click();
  await expect(card.getByTestId("top-holder-row")).toHaveCount(20, { timeout: 15_000 });
  expect(started).toEqual([{ chain: "ethereum", token: TOKEN }]);
  await expect(card).toContainText("Liquidity pool: Uniswap v2");
  await expect(card).toContainText("Exchange wallet: Binance");
  // Ranks 2–11 (the pool is skipped): 999…990 millionths = 0.99%.
  await expect(card.getByTestId("top-holders-top10")).toHaveText(
    "Top 10 hold 1% · excluding pools, burn and lockers: 0.99%",
  );
  await expect(card.getByTestId("top-holders-source")).toContainText("Source: CRYPY Holder Snapshot at block 21000000");
  await expect(card).toContainText("4,321 holders");
  // F-127: no unlabelled wallet holds 1% or more in this fixture.
  await expect(card.getByTestId("top-holders-whales")).toContainText("No whales");
  await expect(card.getByRole("link", { name: "Full list and exports in Holder Snapshot" })).toHaveAttribute(
    "href",
    `/en/tools/holder-snapshot?chain=ethereum&token=${TOKEN}`,
  );
});

test("transfer restrictions: the current max-transaction value read from the token (SafeMoon v1)", async ({ page }) => {
  test.setTimeout(90_000);
  // SafeMoon v1 has a public `_maxTxAmount` getter, today set far above its supply.
  await page.goto("/en/token/bsc/0x8076C74C5e3F5852037F31Ff0093Eeb8c8ADd8D3");
  const restrictions = page.locator("#main").getByTestId("token-restrictions");
  await expect(restrictions).toBeVisible({ timeout: 60_000 });
  const line = restrictions.getByTestId("limit-now-tx");
  await expect(line).toContainText("_maxTxAmount()");
  await expect(line).toContainText(/at most .+ per transaction|whole supply or more/);
  await expect(line.getByText("Heuristic")).toBeVisible();
});
