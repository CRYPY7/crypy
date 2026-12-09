import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Contract Reader upgrade (2026-12-08, approved design): header card, results, Read all, share links, Write tab,
 * Source tab, Events tab, unverified contracts with bytecode selectors, paste-an-ABI and past-block reads. The page's
 * API answers are fixed (page.route) so the checks don't depend on live services; the APIs themselves have unit tests
 * and live checks (LIVE=1 tests/unit/contract-reader-live.test.ts).
 */
const TOKEN = "0x55d398326f99059fF775485246999027B3197955";
const IMPL = "0x43506849D7C04F9138D1A2050bbF3A0c054402dd";
const HOLDER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const UNVERIFIED = "0x8a6Ba1f1fCBC6b8c2c3E1b5A3A3cC7b3a4A0408A";

const view = (
  name: string,
  outputs: { name: string; type: string }[],
  inputs: { name: string; type: string }[] = [],
) => ({
  type: "function",
  name,
  stateMutability: "view",
  inputs,
  outputs,
});

const abi = {
  name: "BEP20USDT",
  functions: [
    view("decimals", [{ name: "", type: "uint8" }]),
    view("symbol", [{ name: "", type: "string" }]),
    view("totalSupply", [{ name: "", type: "uint256" }]),
    view("owner", [{ name: "", type: "address" }]),
    view("balanceOf", [{ name: "", type: "uint256" }], [{ name: "account", type: "address" }]),
    {
      type: "function",
      name: "transfer",
      stateMutability: "nonpayable",
      inputs: [
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
      ],
      outputs: [{ name: "", type: "bool" }],
    },
  ],
  events: [
    {
      type: "event",
      name: "Approval",
      anonymous: false,
      inputs: [
        { name: "owner", type: "address", indexed: true },
        { name: "spender", type: "address", indexed: true },
        { name: "value", type: "uint256", indexed: false },
      ],
    },
  ],
};

const values: Record<string, { kind: string; value: string }> = {
  "decimals()": { kind: "number", value: "18" },
  "symbol()": { kind: "string", value: "USDT" },
  "totalSupply()": { kind: "number", value: "2500000000000000000000" },
  "owner()": { kind: "address", value: HOLDER },
  "balanceOf(address)": { kind: "number", value: "1500000000000000000" },
};

type ReadBody = { calls: { signature: string; args: string[] }[]; auto?: boolean; at?: unknown };

async function mockVerified(page: Page, options: { proxy?: boolean } = {}) {
  const reads: ReadBody[] = [];
  let used = 0;
  await page.route("**/api/v1/contract/abi**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          chain: "bsc",
          address: TOKEN,
          status: "verified",
          exact: false,
          source: "etherscan",
          verification: { sourcify: "none", etherscan: "verified" },
          compiler: "v0.5.16+commit.9c3226ce",
          creation: null,
          proxy: options.proxy
            ? { kind: "beacon", implementation: IMPL, name: "TokenV2", verified: true, selfVerified: false }
            : null,
          abi,
        },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.route("**/api/v1/contract/facts**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          created: { time: 1_598_000_000, creator: HOLDER.toLowerCase(), tx: null },
          lastUpgrade: null,
          upgradeCoverage: "full",
          pending: false,
        },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.route("**/api/v1/contract/read", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { ok: true, data: { usage: { used, max: 10 } }, meta: { sources: [] } } });
    const body = route.request().postDataJSON() as ReadBody;
    reads.push(body);
    if (body.at)
      return route.fulfill({
        status: 403,
        json: { ok: false, error: { code: "FORBIDDEN", retryable: false, reason: "PRO_ONLY" } },
      });
    if (!body.auto) used += 1;
    await route.fulfill({
      json: {
        ok: true,
        data: {
          results: body.calls.map((c) => ({
            signature: c.signature,
            ok: true,
            fields: [{ name: c.signature.split("(")[0], type: "uint256", value: values[c.signature] }],
          })),
          usage: body.auto ? null : { used, max: 10 },
          kinds: { [HOLDER.toLowerCase()]: "wallet" },
        },
        meta: { sources: [], fetchedAt: "" },
      },
    });
  });
  return reads;
}

test("header card: chips, honest verification ticks, creation, and the links to other tools", async ({ page }) => {
  await mockVerified(page, { proxy: true });
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  const header = page.getByTestId("contract-summary");
  await expect(header).toContainText("BEP20USDT");
  await expect(page.getByTestId("proxy-chip")).toHaveText("Beacon proxy · EIP-1967");
  await expect(header).toContainText("Token · USDT");
  await expect(page.getByTestId("implementation-note")).toContainText(
    "Functions come from the current implementation TokenV2",
  );
  await expect(
    page.getByTestId("implementation-note").getByRole("link", { name: "Open implementation" }),
  ).toHaveAttribute("href", new RegExp(`address=${IMPL}`));
  const ticks = page.getByTestId("verification-ticks");
  await expect(ticks).toContainText("Sourcify");
  await expect(ticks).toContainText("BscScan");
  await expect(header).toContainText("v0.5.16+commit.9c3226ce");
  await expect(header).toContainText("2020");
  await expect(header.getByRole("link", { name: "Token safety scan" })).toHaveAttribute(
    "href",
    `/en/token/bsc/${TOKEN}`,
  );
  await expect(header.getByRole("link", { name: "Top holders" })).toHaveAttribute("href", /#sec-holders$/);
  await expect(header.getByRole("link", { name: "Approvals to this contract" })).toBeVisible();
});

test("results: names, token amounts with the raw value, wallet tags, Read all, counter, Write tab needs a wallet", async ({
  page,
}) => {
  const reads = await mockVerified(page);
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  // The no-input reads on opening are free (auto) and fill the cards.
  await expect(page.getByTestId("read-totalSupply")).toContainText("2,500 USDT");
  await expect(page.getByTestId("read-totalSupply")).toContainText("raw 2500000000000000000000");
  await expect(page.getByTestId("read-owner")).toContainText("wallet");
  expect(reads[0]?.auto).toBe(true);
  await expect(page.getByTestId("reads-today")).toContainText("0 of 10 used");

  const balance = page.getByTestId("read-balanceOf");
  // Functions with inputs are a collapsed, numbered list: open the row first.
  await balance.locator("summary").click();
  await balance.getByRole("textbox").fill(HOLDER);
  await balance.getByRole("button", { name: "Read", exact: true }).click();
  await expect(balance).toContainText("1.5 USDT");
  await expect(page.getByTestId("reads-today")).toContainText("1 of 10 used");
  expect(reads.at(-1)).toEqual({
    chain: "bsc",
    address: TOKEN,
    calls: [{ signature: "balanceOf(address)", args: [HOLDER] }],
  });

  await page.getByRole("button", { name: "Read all" }).click();
  await expect(page.getByTestId("reads-today")).toContainText("2 of 10 used");
  expect(reads.at(-1)?.calls.map((c) => c.signature)).toEqual(["decimals()", "symbol()", "totalSupply()", "owner()"]);

  await page.getByRole("tab", { name: /Write \(1\)/ }).click();
  const writes = page.getByTestId("contract-writes");
  await expect(writes).toContainText("Nothing is sent until you confirm in your own wallet.");
  await expect(writes).toContainText("Connect your wallet to test and send a transaction.");
  await expect(page.getByTestId("write-transfer")).toContainText("Normal");
  await expect(page.getByTestId("write-transfer").getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("a shared link never fills in or opens a write", async ({ page }) => {
  const tests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/contract/write/")) tests.push(r.url());
  });
  await mockVerified(page);
  const args = encodeURIComponent(JSON.stringify([HOLDER, "1"]));
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}&fn=transfer(address,uint256)&args=${args}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("USDT");
  await page.getByRole("tab", { name: /Write \(1\)/ }).click();
  const card = page.getByTestId("write-transfer");
  for (const box of await card.getByRole("textbox").all()) await expect(box).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(tests).toEqual([]);
});

test("share links carry the function and inputs (never results) and read again when opened", async ({ page }) => {
  const reads = await mockVerified(page);
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  const balance = page.getByTestId("read-balanceOf");
  // Functions with inputs are a collapsed, numbered list: open the row first.
  await balance.locator("summary").click();
  await balance.getByRole("textbox").fill(HOLDER);
  await balance.getByRole("button", { name: "Read", exact: true }).click();
  await expect(balance).toContainText("1.5 USDT");
  await page.getByTestId("share-result").click();
  await expect(page).toHaveURL(/fn=balanceOf%28address%29/);
  const url = page.url();
  expect(url).toContain(`args=${encodeURIComponent(JSON.stringify([HOLDER]))}`);
  expect(url).not.toMatch(/1500000000000000000|USDT/);

  const before = reads.length;
  await page.goto(url);
  await expect(page.getByTestId("read-balanceOf").getByRole("textbox")).toHaveValue(HOLDER);
  await expect(page.getByTestId("read-balanceOf")).toContainText("1.5 USDT");
  await expect(page.getByTestId("shared-link")).toContainText("balanceOf(address)");
  expect(reads.slice(before).some((r) => !r.auto && r.calls[0]?.signature === "balanceOf(address)")).toBe(true);
});

test("past-block reads are Pro: a free visitor gets a clear message", async ({ page }) => {
  await mockVerified(page);
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("USDT");
  await page.getByRole("radio", { name: /Past block or date/ }).check();
  await page.getByLabel("Block number").fill("1000000");
  await page.getByRole("button", { name: "Read all" }).click();
  await expect(page.getByText("Reading at a past block or date is part of CRYPY Pro.")).toBeVisible();
});

test("Source tab shows verified files as text only, with line numbers", async ({ page }) => {
  await mockVerified(page);
  await page.route("**/api/v1/contract/source**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          via: "etherscan",
          name: "BEP20USDT",
          compiler: "v0.5.16",
          files: [
            {
              path: "BEP20USDT.sol",
              content: 'pragma solidity 0.5.16;\n// <img src=x onerror="alert(1)">\ncontract BEP20USDT {}',
            },
            { path: "Lib.sol", content: "library L {}" },
          ],
        },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await page.getByRole("tab", { name: "Source" }).click();
  const code = page.getByTestId("source-code");
  await expect(code).toContainText('// <img src=x onerror="alert(1)">');
  await expect(code.locator("img")).toHaveCount(0);
  await expect(page.getByTestId("source-tab")).toContainText("Verified source from BscScan");
  await page.getByRole("button", { name: "Lib.sol" }).click();
  await expect(code).toContainText("library L {}");
  await expect(page.getByRole("button", { name: "ABI JSON" })).toBeVisible();
});

test("Events tab decodes events and links an Approval to the owner's approvals", async ({ page }) => {
  await mockVerified(page);
  await page.route("**/api/v1/contract/events**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          full: false,
          from: 1,
          to: 5000,
          cursor: null,
          gaps: 0,
          rows: [
            {
              block: 4999,
              logIndex: 1,
              tx: `0x${"ab".repeat(32)}`,
              time: 1_765_000_000,
              name: "Approval",
              signature: "Approval(address,address,uint256)",
              topic0: null,
              fields: [
                { name: "owner", type: "address", value: { kind: "address", value: HOLDER } },
                { name: "spender", type: "address", value: { kind: "address", value: IMPL } },
                { name: "value", type: "uint256", value: { kind: "number", value: "3000000000000000000" } },
              ],
            },
          ],
        },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("USDT");
  await page.getByRole("tab", { name: "Events" }).click();
  await expect(page.getByTestId("events-tab").getByLabel("Event", { exact: true })).toContainText("All events (1)");
  await page.getByRole("button", { name: "Show events" }).click();
  const row = page.getByTestId("event-row");
  await expect(row).toContainText("Approval");
  await expect(row).toContainText("3 USDT");
  await expect(row.getByRole("link", { name: "Check this approval" })).toHaveAttribute(
    "href",
    `/en/address/${HOLDER}/approvals`,
  );
  // CSV is Pro.
  await expect(page.getByRole("button", { name: /CSV/ })).toBeDisabled();
});

test("an unverified contract lists bytecode functions, reads a guessed one, and accepts a pasted ABI", async ({
  page,
}) => {
  const reads: ReadBody[] = [];
  await page.route("**/api/v1/contract/abi**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { status: "not-verified", verification: { sourcify: "none", etherscan: "missing" }, proxy: null },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.route("**/api/v1/contract/selectors**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          status: "ok",
          functions: [
            { selector: "0x18160ddd", signature: "totalSupply()" },
            { selector: "0x69fe0e2d", signature: "setFee(uint256)" },
            { selector: "0x12345678", signature: null },
          ],
        },
        meta: { sources: [], fetchedAt: "" },
      },
    }),
  );
  await page.route("**/api/v1/contract/read", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { ok: true, data: { usage: { used: 0, max: 10 } }, meta: { sources: [] } } });
    const body = route.request().postDataJSON() as ReadBody;
    reads.push(body);
    await route.fulfill({
      json: {
        ok: true,
        data: {
          results: body.calls.map((c) => ({
            signature: c.signature,
            ok: true,
            fields: [{ name: "totalSupply", type: "uint256", value: { kind: "number", value: "777" } }],
          })),
          usage: null,
          kinds: {},
        },
        meta: { sources: [], fetchedAt: "" },
      },
    });
  });
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${UNVERIFIED}`);
  const box = page.getByTestId("unverified");
  await expect(box).toContainText("Unverified contract");
  await expect(box).toContainText("3 found · 2 named");
  const rows = page.getByTestId("selector-row");
  await expect(rows.nth(0)).toContainText("read possible");
  await expect(rows.nth(1)).toContainText("write");
  await expect(rows.nth(2)).toContainText("Unknown");
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
  await rows.nth(0).getByRole("button", { name: "Read" }).click();
  await expect(rows.nth(0)).toContainText("777");
  expect((reads[0]?.calls[0] as { fn?: { name: string } }).fn?.name).toBe("totalSupply");
  await expect(box.getByRole("link", { name: "Compare bytecode" })).toHaveAttribute("href", new RegExp(UNVERIFIED));

  await box.getByRole("button", { name: "Paste an ABI yourself" }).click();
  const paste = page.getByTestId("paste-abi");
  await paste.getByRole("textbox").fill("not json");
  await paste.getByRole("button", { name: "Use this ABI" }).click();
  await expect(paste).toContainText("This isn't valid JSON.");
  await paste.getByRole("textbox").fill(JSON.stringify([view("totalSupply", [{ name: "", type: "uint256" }])]));
  await paste.getByRole("button", { name: "Use this ABI" }).click();
  await expect(page.getByTestId("contract-summary")).toContainText("ABI pasted by you");
  await expect(page.getByText("Using an ABI you pasted. It isn't verified")).toBeVisible();
  await expect(page.getByTestId("read-totalSupply")).toContainText("777");
});

test("390 px: the loaded reader doesn't scroll sideways", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "the viewport is set here; one run is enough");
  await page.setViewportSize({ width: 390, height: 844 });
  await mockVerified(page, { proxy: true });
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("USDT");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `page is ${overflow}px wider than the screen`).toBeLessThanOrEqual(0);
});

test("the Write tab passes the accessibility checks", async ({ page }) => {
  await mockVerified(page);
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("USDT");
  await page.getByRole("tab", { name: /Write \(1\)/ }).click();
  await expect(page.getByTestId("write-transfer")).toBeVisible();
  const result = await new AxeBuilder({ page })
    .include("[data-testid=contract-writes]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("layout: one toolbar row, a name | value table, constants grouped, refused reads as a neutral note", async ({
  page,
}) => {
  await mockVerified(page, { proxy: true });
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${TOKEN}`);
  await expect(page.getByTestId("read-totalSupply")).toContainText("2,500 USDT");
  // Results are a table: the name is the row header and the value sits beside it.
  await expect(page.getByRole("rowheader", { name: /totalSupply/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy value: totalSupply" })).toBeVisible();
  // The read-at choice is a two-option switch in the toolbar.
  await expect(page.getByRole("radio", { name: "Latest block" })).toHaveAttribute("aria-checked", "true");
  // Functions with inputs start collapsed and numbered.
  const balance = page.getByTestId("read-balanceOf");
  await expect(balance).toContainText("1");
  await expect(balance.getByRole("textbox")).toBeHidden();
  await balance.locator("summary").click();
  await expect(balance.getByRole("textbox")).toBeVisible();
});
