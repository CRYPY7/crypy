import { expect, test } from "@playwright/test";

/** Browser-only tools batch U5: nothing typed or pasted may leave the page. */
function trackRequests(page: import("@playwright/test").Page) {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (!new URL(request.url()).pathname.startsWith("/_next/static/")) urls.push(request.url());
  });
  return urls;
}

test("profit calculator: average cost, profit and break-even from two buys", async ({ page }) => {
  await page.goto("/en/tools/profit-calculator", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  await page.getByRole("textbox", { name: "Amount bought (buy 1)" }).fill("1");
  await page.getByRole("textbox", { name: "Price paid per coin (buy 1)" }).fill("2000");
  await page.getByRole("button", { name: "Add another buy" }).click();
  await page.getByRole("textbox", { name: "Amount bought (buy 2)" }).fill("1");
  await expect(page.getByText("Type both the amount and the price for this buy.")).toBeVisible();
  await page.getByRole("textbox", { name: "Price paid per coin (buy 2)" }).fill("3000");
  await page.getByRole("textbox", { name: "Buy fees (optional)" }).fill("10");
  await page.getByRole("textbox", { name: "Selling price" }).fill("2000");
  await page.getByRole("textbox", { name: "Selling fee (optional)" }).fill("0.1");
  // Paid 5,010 for 2 coins; sold for 4,000 minus a 4.00 fee.
  await expect(page.getByText("$2,505.00")).toBeVisible();
  await expect(page.getByText("-$1,014.00")).toBeVisible();
  await expect(page.getByText("$2,507.51")).toBeVisible();
  expect(requests).toEqual([]);
});

test("profit calculator: buys imported from an exchange CSV, read in the browser only (F-102)", async ({ page }) => {
  await page.goto("/en/tools/profit-calculator", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  const file = (lines: string[]) => ({
    name: "trades.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\n")),
  });
  await page
    .getByTestId("buy-file")
    .setInputFiles(
      file([
        "asset,side,amount,price,fee",
        "ETH,buy,1,2000,5",
        "ETH,buy,1,3000,5",
        "ETH,sell,0.5,3500,0",
        "BTC,buy,0.1,40000,0",
      ]),
    );
  const status = page.getByTestId("profit-import-status");
  await expect(status).toContainText("4 trades read, for 2 coins.");
  // Two coins: the visitor picks one (largest cost first).
  await page.getByTestId("profit-import-asset").selectOption("ETH");
  await page.getByRole("button", { name: "Use these buys" }).click();
  await expect(status).toContainText("ETH: 2 buy rows filled in from your file.");
  await expect(status).toContainText("The file also has 1 sells of this coin");
  await expect(page.getByRole("textbox", { name: "Price paid per coin (buy 2)" })).toHaveValue("3000");
  await expect(page.getByRole("textbox", { name: "Buy fees (optional)" })).toHaveValue("10");
  await page.getByRole("textbox", { name: "Selling price" }).fill("2000");
  await expect(page.getByText("-$1,010.00")).toBeVisible();
  await page.getByTestId("buy-file").setInputFiles(file(["name,city", "a,b"]));
  await expect(page.getByRole("alert").filter({ hasText: "No columns for the coin" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("bytecode comparer: the example is the same code with different metadata", async ({ page }) => {
  await page.goto("/en/tools/bytecode-compare", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByTestId("bytecode-verdict")).toContainText("Same code, different metadata");
  await expect(page.getByText("solc 0.8.26").first()).toBeVisible();
  await page.getByRole("textbox", { name: "Second bytecode" }).fill("0x60806040zz");
  await expect(page.getByText("Only hex characters (0–9, a–f) are allowed.")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Second bytecode" })
    .fill("0x363d3d373d3d3d363d73bebebebebebebebebebebebebebebebebebebebe5af43d82803e903d91602b57fd5bf3");
  await expect(page.getByTestId("bytecode-verdict")).toContainText("Different code");
  await expect(page.getByText(/A minimal proxy \(EIP-1167\)/)).toBeVisible();
  expect(requests).toEqual([]);
});

test("bytecode comparer: two deployed contracts side by side, with their settings (F-073)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/en/tools/bytecode-compare", { waitUntil: "networkidle" });
  const first = page.getByTestId("bytecode-load-a");
  const second = page.getByTestId("bytecode-load-b");
  await first.getByRole("combobox", { name: "Network" }).selectOption("ethereum");
  await second.getByRole("combobox", { name: "Network" }).selectOption("ethereum");
  // USDC and USDT on Ethereum: different code; USDC is an older OpenZeppelin proxy.
  await first.getByRole("textbox", { name: "Contract address" }).fill("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  await first.getByRole("button", { name: "Load code" }).click();
  await second.getByRole("textbox", { name: "Contract address" }).fill("0xdAC17F958D2ee523a2206206994597C13D831ec7");
  await second.getByRole("button", { name: "Load code" }).click();
  await expect(page.getByTestId("bytecode-verdict")).toContainText("Different code", { timeout: 60_000 });
  const settings = page.getByTestId("bytecode-settings");
  await expect(settings).toContainText("Settings read on-chain");
  await expect(settings).toContainText("Proxy implementation (EIP-1967)");
  await expect(settings).toContainText("Different");
  await expect(page.getByText("Loaded from Ethereum:").first()).toBeVisible();
  // An address with no code is said plainly.
  await first.getByRole("textbox", { name: "Contract address" }).fill("0x000000000000000000000000000000000000dEaD");
  await first.getByRole("button", { name: "Load code" }).click();
  await expect(first.getByText("No contract is deployed at this address on Ethereum.")).toBeVisible({
    timeout: 30_000,
  });
  await first.getByRole("textbox", { name: "Contract address" }).fill("0x123");
  await first.getByRole("button", { name: "Load code" }).click();
  await expect(first.getByText(/Enter a contract address/)).toBeVisible();
});

test("NFT URI decoder: on-chain example shows traits and an image; a script is flagged", async ({ page }) => {
  await page.goto("/en/tools/nft-uri-decoder", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByText("Example #7", { exact: true })).toBeVisible();
  await expect(page.getByTestId("nft-traits")).toContainText("Circle");
  await expect(page.getByRole("img", { name: "Image of Example #7" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Token URI or metadata JSON" })
    .fill('{"name":"Bad","image":"https://example.com/1.png","external_url":"javascript:alert(1)"}');
  await expect(page.getByTestId("nft-findings")).toContainText("External link: A javascript: link");
  await expect(page.getByTestId("nft-findings")).toContainText("Image: Stored on an ordinary web server");
  await page.getByRole("textbox", { name: "Token URI or metadata JSON" }).fill("ipfs://QmHash/{id}.json");
  await page.getByRole("textbox", { name: "Token id (optional)" }).fill("1");
  await expect(page.getByText(`https://ipfs.io/ipfs/QmHash/${"0".repeat(63)}1.json`)).toBeVisible();
  expect(requests).toEqual([]);
});

test("calldata gas: an ERC-20 transfer's intrinsic gas and floor", async ({ page }) => {
  await page.goto("/en/tools/calldata-gas", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  await page.getByRole("button", { name: "Try an example" }).click();
  // 68 bytes: 27 non-zero, 41 zero → 21,000 + 41×4 + 27×16 = 21,596; floor 21,000 + 10 × 149 = 22,490.
  await expect(page.getByText("21,596 gas")).toBeVisible();
  await expect(page.getByText("22,490 gas")).toBeVisible();
  await expect(page.getByTestId("calldata-floor")).toContainText("less than 894 gas");
  await expect(page.getByRole("link", { name: "Decode this data" })).toHaveAttribute(
    "href",
    /\/en\/tools\/tx-decoder#data=0xa9059cbb/,
  );
  expect(requests).toEqual([]);
});

test("contract address predictor: CREATE and CREATE2 examples, in the browser (X-04)", async ({ page }) => {
  await page.goto("/en/tools/address-predictor", { waitUntil: "networkidle" });
  const requests = trackRequests(page);
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByTestId("predicted-address")).toContainText("0xcd234A471b72ba2F1Ccf0A70FCABA648a5eeCD8d");
  await page.getByRole("radio", { name: "CREATE2 (factory, salt and code)" }).check();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByTestId("predicted-address")).toContainText("0x4D1A2e2bB4F88F0250f26Ffff098B0b30B26BF38");
  await page.getByRole("textbox", { name: "Salt" }).fill("0xzz");
  await expect(page.getByText(/The salt must be hex/)).toBeVisible();
  expect(requests).toEqual([]);
});

test("favourite and recent tools are kept in this browser (F-283)", async ({ page }) => {
  await page.goto("/en/tools/keccak-hash", { waitUntil: "networkidle" });
  await page.getByTestId("tool-favourite").click();
  await expect(page.getByTestId("tool-favourite")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/en/tools/address-predictor", { waitUntil: "networkidle" });
  await page.goto("/en/tools", { waitUntil: "networkidle" });
  await expect(page.getByTestId("favourite-tools")).toContainText("Keccak-256 Hash & Function Selector");
  await expect(page.getByTestId("recent-tools").getByRole("link").first()).toHaveText("Contract Address Predictor");
  await page.getByTestId("my-tools").getByRole("button", { name: "Clear" }).click();
  await expect(page.getByTestId("recent-tools")).toHaveCount(0);
  await expect(page.getByTestId("favourite-tools")).toBeVisible();
});
