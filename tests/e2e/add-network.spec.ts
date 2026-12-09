import { expect, type Page, test } from "@playwright/test";

/**
 * Add Network (X-03, task 7): the searchable list of EVM networks, node checks before adding (answers fixed with
 * page.route), and the add flow against a fake injected wallet. Nothing is added unless the button is pressed.
 */
type Health = { status: string; latencyMs?: number; blockAgeSec?: number; answeredChainId?: number };

async function fakeWallet(page: Page) {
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
}

const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __calls: { method: string; params: unknown[] }[] }).__calls);

/** Fixed node checks: `pick(url, index)` gives each requested node's answer. */
async function fakeHealth(page: Page, pick: (url: string, index: number) => Health) {
  await page.route("**/api/v1/rpc-health", async (route) => {
    const { rpcs } = route.request().postDataJSON() as { rpcs: string[] };
    await route.fulfill({
      json: { ok: true, data: { results: Object.fromEntries(rpcs.map((u, i) => [u, pick(u, i)])) } },
    });
  });
}

test("search finds a network by chain ID, name or coin", async ({ page }) => {
  await page.goto("/en/tools/add-network");
  await expect(page.getByTestId("popular-networks").getByRole("link")).toHaveCount(12);
  const search = page.getByTestId("network-search");
  // The whole list (700 KB) loads after the page opens: give it time on a busy test machine.
  await expect(page.getByTestId("network-count").filter({ visible: true })).toContainText(/\d,\d{3} networks/, {
    timeout: 20_000,
  });
  await search.fill("56");
  await expect(page.getByTestId("network-row").first()).toHaveAttribute("data-chain", "56");
  await expect(page.getByTestId("network-row").first()).toContainText("BNB Chain");
  await expect(page).toHaveURL(/search=56/);
  await search.fill("arbitrum");
  await expect(page.getByTestId("network-row").first()).toHaveAttribute("data-chain", "42161");
  await search.fill("sepolia");
  await expect(page.getByTestId("network-empty")).toBeVisible();
  await page.getByTestId("show-testnets").check();
  await expect(page.locator('[data-chain="11155111"]')).toBeVisible();
  await search.fill("");
  await page.getByRole("button", { name: "Layer 2", exact: true }).click();
  await expect(page.locator('[data-chain="42161"]')).toBeVisible();
  await expect(page.locator('[data-chain="56"]')).toHaveCount(0);
});

test("a shared link opens a network without adding it; the fastest working node is added", async ({ page }) => {
  await fakeWallet(page);
  // Node 1 answers for another chain, node 2 is slow, node 3 is the fastest working one.
  await fakeHealth(page, (_, i) =>
    i === 0
      ? { status: "mismatch", latencyMs: 50, answeredChainId: 1 }
      : i === 1
        ? { status: "slow", latencyMs: 1_800, blockAgeSec: 2 }
        : { status: "ok", latencyMs: 100 + i * 10, blockAgeSec: 2 },
  );
  await page.goto("/en/tools/add-network?chain=56");
  const details = page.getByTestId("chain-details");
  await expect(details).toBeVisible();
  await expect(details.getByTestId("chain-coverage")).toContainText("Supported by CRYPY");
  const rows = details.getByTestId("rpc-row");
  await expect(rows.first()).toContainText("Wrong chain ID (1)");
  await expect(rows.first().getByRole("radio")).toBeDisabled();
  await expect(rows.nth(2).getByRole("radio")).toBeChecked();
  const picked = await rows.nth(2).getByRole("radio").getAttribute("value");
  expect(await calls(page)).toEqual([]); // opening the link asked the wallet nothing
  await details.getByTestId("add-network-button").click();
  await expect(details.getByTestId("add-to-wallet-result")).toHaveText(/was added to your wallet/);
  const made = await calls(page);
  expect(made.map((c) => c.method)).toEqual(["wallet_switchEthereumChain", "wallet_addEthereumChain"]);
  expect(made[1]!.params).toEqual([
    expect.objectContaining({ chainId: "0x38", rpcUrls: [picked], blockExplorerUrls: ["https://bscscan.com"] }),
  ]);
});

test("adding is blocked when no node answers with the right chain ID", async ({ page }) => {
  await fakeWallet(page);
  await fakeHealth(page, () => ({ status: "mismatch", latencyMs: 80, answeredChainId: 1 }));
  await page.goto("/en/tools/add-network?search=zora");
  await page.locator('[data-chain="7777777"] button[aria-expanded]').click();
  const details = page.getByTestId("chain-details");
  await expect(details.getByTestId("chain-coverage")).toContainText("From the public chain list");
  await expect(details.getByTestId("add-blocked")).toContainText("different chain ID");
  await expect(details.getByTestId("add-network-button")).toBeDisabled();
  expect(await calls(page)).toEqual([]);
});

test("the node check refuses addresses outside the list", async ({ request, baseURL }) => {
  const response = await request.post("/api/v1/rpc-health", {
    headers: { origin: baseURL! },
    data: { chainId: 56, rpcs: ["https://evil.example.org"] },
  });
  expect((await response.json()).error?.code).toBe("INVALID_INPUT");
});

test("a popular network's page shows its details", async ({ page }) => {
  await fakeHealth(page, () => ({ status: "ok", latencyMs: 90, blockAgeSec: 1 }));
  await page.goto("/en/tools/add-network/bnb-chain");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add BNB Chain to your wallet");
  await expect(page).toHaveTitle(/Add BNB Chain to MetaMask \(chain ID 56\)/);
  await expect(page.getByTestId("add-network-button")).toBeEnabled();
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("search and details fit a phone screen", async ({ page }) => {
    await fakeHealth(page, () => ({ status: "ok", latencyMs: 90, blockAgeSec: 1 }));
    await page.goto("/en/tools/add-network");
    await page.getByTestId("network-search").fill("base");
    await page.locator('[data-chain="8453"] button[aria-expanded]').click();
    await expect(page.getByTestId("add-network-button")).toBeEnabled();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
