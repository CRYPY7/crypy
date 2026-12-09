import { expect, test } from "@playwright/test";

/**
 * Wallet-safety batch 2: ENS (F-247, F-248) and labels (F-014) with live data; Add Network (X-03) against a fake
 * injected wallet; Contract Reader (F-186) and verified-ABI decoding (F-024) with fixed API answers (page.route).
 */
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

test("an ENS name in the search opens its address, which shows its primary name", async ({ page }) => {
  await page.goto("/en");
  const search = page.getByRole("search").filter({ visible: true }).first();
  await search.getByRole("combobox").fill("vitalik.eth");
  await search.getByRole("combobox").press("Enter");
  await page.waitForURL(new RegExp(`/en/address/${VITALIK}`, "i"), { timeout: 30_000 });
  await expect(page.getByTestId("ens-name")).toContainText("vitalik.eth", { timeout: 30_000 });
});

test("an unknown ENS name is explained, not sent to a page", async ({ page }) => {
  await page.goto("/en");
  const search = page.getByRole("search").filter({ visible: true }).first();
  await search.getByRole("combobox").fill("no-such-name-crypy-e2e-2026.eth");
  await search.getByRole("combobox").press("Enter");
  await expect(page.getByText(/doesn't point to any Ethereum address/)).toBeVisible({ timeout: 30_000 });
});

test("your own label is saved in the browser and shown on the address page", async ({ page }) => {
  await page.goto(`/en/address/${VITALIK}`);
  const own = page.getByTestId("own-label");
  await own.getByRole("button", { name: "Add your label" }).click();
  await own.getByRole("textbox", { name: "Your label for this address" }).fill("Vitalik test");
  await own.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("own-label-value")).toHaveText("Vitalik test");
  const saved = await page.evaluate(() => window.localStorage.getItem("crypy.addressBook"));
  expect(saved).toContain("Vitalik test");
  await page.reload();
  await expect(page.getByTestId("own-label-value")).toHaveText("Vitalik test");
});

test("an address that only looks like a saved one is flagged", async ({ page }) => {
  await page.addInitScript((address) => {
    window.localStorage.setItem(
      "crypy.addressBook",
      JSON.stringify({ v: 1, entries: [{ address, label: "My wallet", addedAt: 0 }] }),
    );
  }, VITALIK);
  // Same first and last characters, different middle (lower case: no checksum to fail).
  const poisoned = `0xd8da${"0".repeat(32)}6045`;
  await page.goto(`/en/address/${poisoned}`);
  await expect(page.getByRole("alert").filter({ hasText: "looks like “My wallet”" })).toBeVisible();
});

test("Add Network asks the wallet to switch, then to add a network it doesn't know", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { __calls: unknown[] }).__calls = calls;
    (window as unknown as { ethereum: unknown }).ethereum = {
      request: async (args: { method: string; params?: unknown }) => {
        calls.push(args);
        if (args.method === "wallet_switchEthereumChain")
          throw Object.assign(new Error("Unrecognized chain ID"), { code: 4902 });
        return null;
      },
    };
  });
  await page.goto("/en/tools/add-network");
  const bsc = page.getByTestId("network-bsc");
  await expect(bsc).toContainText("56");
  await bsc.getByRole("button", { name: "Add BNB Chain to wallet" }).click();
  await expect(bsc.getByTestId("add-to-wallet-result")).toHaveText(/was added to your wallet/);
  const calls = await page.evaluate(
    () => (window as unknown as { __calls: { method: string; params: unknown }[] }).__calls,
  );
  expect(calls.map((c) => c.method)).toEqual(["wallet_switchEthereumChain", "wallet_addEthereumChain"]);
  expect(calls[1]!.params).toEqual([
    expect.objectContaining({ chainId: "0x38", blockExplorerUrls: ["https://bscscan.com"] }),
  ]);
});

const abiAnswer = {
  ok: true,
  data: {
    chain: "ethereum",
    address: USDC,
    status: "verified",
    exact: false,
    proxy: {
      implementation: "0x43506849D7C04F9138D1A2050bbF3A0c054402dd",
      name: "FiatTokenV2_2",
      verified: true,
      selfVerified: true,
    },
    abi: {
      name: "FiatTokenProxy",
      functions: [
        {
          type: "function",
          name: "decimals",
          stateMutability: "view",
          inputs: [],
          outputs: [{ name: "", type: "uint8" }],
        },
        {
          type: "function",
          name: "totalSupply",
          stateMutability: "view",
          inputs: [],
          outputs: [{ name: "", type: "uint256" }],
        },
        {
          type: "function",
          name: "balanceOf",
          stateMutability: "view",
          inputs: [{ name: "account", type: "address" }],
          outputs: [{ name: "", type: "uint256" }],
        },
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
    },
  },
  meta: { sources: ["sourcify"], fetchedAt: "2026-12-02T00:00:00Z" },
};

test("Contract Reader loads verified functions, reads them, and writes nothing without a wallet", async ({ page }) => {
  const reads: unknown[] = [];
  await page.route("**/api/v1/contract/abi**", (route) => route.fulfill({ json: abiAnswer }));
  await page.route("**/api/v1/contract/read", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { ok: true, data: { usage: { used: 0, max: 10 } }, meta: { sources: [] } } });
    const body = route.request().postDataJSON() as { calls: { signature: string; args: string[] }[] };
    reads.push(body);
    const value: Record<string, string> = {
      "decimals()": "6",
      "totalSupply()": "52000000000000000",
      "balanceOf(address)": "1500000",
    };
    await route.fulfill({
      json: {
        ok: true,
        data: {
          results: body.calls.map((c) => ({
            signature: c.signature,
            ok: true,
            fields: [{ name: "arg0", type: "uint256", value: { kind: "number", value: value[c.signature] } }],
          })),
        },
        meta: { sources: [], fetchedAt: "" },
      },
    });
  });
  await page.goto(`/en/tools/contract-reader?chain=ethereum&address=${USDC}`);
  await expect(page.getByTestId("contract-summary")).toContainText("FiatTokenProxy");
  await expect(page.getByTestId("implementation-note")).toContainText(
    "Functions come from the current implementation FiatTokenV2_2",
  );
  await expect(page.getByTestId("read-totalSupply")).toContainText("52000000000000000");
  await expect(page.getByTestId("read-totalSupply")).toContainText("52,000,000,000");
  const balance = page.getByTestId("read-balanceOf");
  // Functions with inputs are a collapsed, numbered list: open the row first.
  await balance.locator("summary").click();
  await balance.getByRole("textbox").fill(VITALIK);
  await balance.getByRole("button", { name: "Read", exact: true }).click();
  await expect(balance).toContainText("1500000");
  expect(reads).toHaveLength(2);
  expect(reads[0]).toMatchObject({ auto: true });
  expect(reads[1]).toEqual({
    chain: "ethereum",
    address: USDC,
    calls: [{ signature: "balanceOf(address)", args: [VITALIK] }],
  });
  await expect(page.getByRole("tab", { name: /Write \(1\)/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^transfer/ })).toHaveCount(0);
});

test("the transaction decoder decodes with a verified contract's code; the data stays in the browser", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) sent.push(r.url());
  });
  await page.route("**/api/v1/contract/abi**", (route) => route.fulfill({ json: abiAnswer }));
  await page.goto(`/en/tools/tx-decoder#contract=ethereum:${USDC}`);
  await expect(page.getByTestId("abi-loaded")).toContainText("FiatTokenProxy: 4 functions loaded.");
  const data = `0xa9059cbb000000000000000000000000${VITALIK.slice(2).toLowerCase()}${1_000_000n.toString(16).padStart(64, "0")}`;
  await page
    .getByRole("textbox", { name: /call data|input data/i })
    .first()
    .fill(data);
  await expect(page.getByTestId("abi-decoded")).toContainText("transfer(address,uint256)");
  await expect(page.getByTestId("abi-decoded")).toContainText(VITALIK);
  expect(sent.every((url) => !url.includes("a9059cbb"))).toBe(true);
});
