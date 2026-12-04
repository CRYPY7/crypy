import { expect, test } from "@playwright/test";

/**
 * Transaction Preview with a fixed API answer (page.route): the request that leaves the browser, the
 * rendering of the simulation, and the hand-over from the Signature Safety Checker (session storage, not the link).
 */
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

const answer = {
  ok: true,
  data: {
    chain: "ethereum",
    from: VITALIK,
    to: USDT,
    value: "0",
    status: "success",
    revertReason: null,
    gasUsed: "46109",
    block: "26551890",
    functionName: "approve",
    toKind: "contract",
    toName: "Tether USD",
    toVerified: true,
    changes: [],
    approvals: [
      {
        kind: "amount",
        token: USDT,
        spender: PERMIT2,
        amount: "115792089237316195423570985008687907853269984665640564039457584007913129639935",
        unlimited: true,
        revoke: false,
        symbol: "USDT",
        decimals: 6,
        spenderName: "Uniswap Permit2",
      },
    ],
    findings: [{ severity: "critical", key: "unlimited", subjects: [PERMIT2] }],
    verdict: "danger",
    truncated: false,
    listsMissing: false,
  },
  meta: { sources: [], fetchedAt: "2026-12-03T00:00:00Z" },
};

test("Transaction Preview simulates a pasted request and shows what it would grant", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route("**/api/v1/tx-preview", async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: answer });
  });
  await page.goto("/en/tools/tx-preview");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByLabel("Sender (your wallet address)")).toHaveValue(VITALIK);
  await expect(page.getByText("Network from the request: Ethereum.")).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("preview-verdict")).toContainText("Danger signs found");
  const result = page.getByTestId("tx-preview");
  await expect(result).toContainText("Unlimited USDT to");
  await expect(result).toContainText("Uniswap Permit2");
  await expect(result).toContainText("Would succeed");
  await expect(result).toContainText("spend an unlimited amount");
  expect(bodies).toEqual([
    {
      chain: "ethereum",
      from: VITALIK,
      to: USDT,
      value: "0",
      data: `0x095ea7b3000000000000000000000000${PERMIT2.slice(2).toLowerCase()}${"f".repeat(64)}`,
      gas: null,
      delegation: false,
    },
  ]);
});

test("Transaction Preview explains input it can't use, without calling the server", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/v1/tx-preview", (route) => {
    calls++;
    return route.fulfill({ json: answer });
  });
  await page.goto("/en/tools/tx-preview");
  const box = page.getByLabel("Transaction request");
  await box.fill(`0x${"ab".repeat(32)}`);
  await expect(page.getByText(/For a transaction hash, use the Transaction Checker/)).toBeVisible();
  await box.fill(JSON.stringify({ to: USDT, data: "0x095ea7b3", chainId: "0x89a" }));
  await expect(page.getByText("The request is for a network CRYPY doesn't support yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toBeDisabled();
  expect(calls).toBe(0);
});

test("the Signature Safety Checker hands a transaction request to the preview", async ({ page }) => {
  await page.goto("/en/tools/signature-decoder");
  const request = JSON.stringify({ from: VITALIK, to: USDT, value: "0x0", data: "0x095ea7b3" });
  await page.getByLabel("What the wallet asks you to sign or send").fill(request);
  const link = page.getByTestId("preview-link");
  await expect(link).toHaveAttribute("href", "/en/tools/tx-preview");
  await link.click();
  await page.waitForURL(/\/en\/tools\/tx-preview$/);
  await expect(page.getByLabel("Transaction request")).toHaveValue(request);
  await expect(page.getByLabel("Sender (your wallet address)")).toHaveValue(VITALIK);
});
