import { expect, test } from "@playwright/test";

/**
 * Wallet-safety batch 1: Signature Safety Checker (X-01) and Website Safety Check (X-02). The outside lists are
 * replaced by fixed answers here (page.route), so the tests check what the pages send and show, not the lists' data.
 */
function trackApi(page: import("@playwright/test").Page) {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) urls.push(request.url());
  });
  return urls;
}

test("signature checker: approve-all is dangerous, and only addresses are sent when asked", async ({ page }) => {
  await page.route("**/api/v1/address-flags**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          flagged: { "0x5a0b54d5dc17e0aadc383d2db43b0a0d3e029c4c": ["scamsniffer"] },
          listAt: "2026-12-01T00:00:00Z",
        },
        meta: { sources: [], fetchedAt: "2026-12-01T00:00:00Z" },
      },
    }),
  );
  await page.goto("/en/tools/signature-decoder", { waitUntil: "networkidle" });
  const api = trackApi(page);
  await page.getByRole("button", { name: "Approve all NFTs" }).click();
  await expect(page.getByTestId("signature-verdict")).toContainText("Danger");
  await expect(page.getByText(/take every NFT you hold of this collection/)).toBeVisible();
  expect(api).toEqual([]);
  await page.getByRole("button", { name: "Check addresses against drainer lists" }).click();
  await expect(page.getByTestId("signature-lists")).toContainText("is on a drainer list (ScamSniffer)");
  expect(api).toHaveLength(1);
  const sent = new URL(api[0]!);
  expect([...sent.searchParams.keys()]).toEqual(["addresses"]);
  expect(sent.searchParams.get("addresses")?.split(",")).toEqual([
    "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D",
    "0x5A0b54D5dc17e0AadC383d2db43B0a0D3E029c4c",
  ]);
});

test("signature checker: an EIP-7702 authorization and a sign-in for another site are flagged", async ({ page }) => {
  await page.goto("/en/tools/signature-decoder", { waitUntil: "networkidle" });
  const api = trackApi(page);
  await page.getByRole("button", { name: "EIP-7702 authorization" }).click();
  await expect(page.getByRole("heading", { name: /EIP-7702 authorization/ })).toBeVisible();
  await expect(page.getByText(/covers every chain/)).toBeVisible();
  const box = page.getByRole("textbox", { name: "What the wallet asks you to sign or send" });
  await box.fill(
    "app.example.org wants you to sign in with your Ethereum account:\n0x5a0b54d5dc17e0aadc383d2db43b0a0d3e029c4c\n\nNonce: 1234\nIssued At: 2026-12-01T00:00:00Z",
  );
  await page.getByRole("textbox", { name: "Website you're on (optional)" }).fill("https://app-example.org/login");
  await expect(page.getByTestId("signature-verdict")).toContainText("Danger");
  await expect(page.getByText(/likely phishing/)).toBeVisible();
  expect(api).toEqual([]);
});

test("website check: only the host is sent, and a blocklisted site gets a clear verdict", async ({ page }) => {
  await page.route("**/api/v1/site-check**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          host: "uniswap-claim.netlify.app",
          verdict: "blocked",
          blocked: [{ source: "scamsniffer", domain: "uniswap-claim.netlify.app" }],
          known: false,
          lookalike: null,
          signals: [
            { kind: "openHost", host: "netlify.app" },
            { kind: "brand", brand: "uniswap", official: "uniswap.org" },
          ],
          lists: { metamask: "2026-12-01T00:00:00Z", scamsniffer: "2026-12-01T00:00:00Z" },
        },
        meta: { sources: [], fetchedAt: "2026-12-01T00:00:00Z" },
      },
    }),
  );
  await page.goto("/en/tools/site-checker", { waitUntil: "networkidle" });
  const api = trackApi(page);
  const input = page.getByRole("textbox", { name: "Website or link" });
  await input.fill("https://Uniswap-Claim.netlify.app/claim?wallet=0xabc#secret");
  await expect(page.getByText("Only the website name is checked: uniswap-claim.netlify.app")).toBeVisible();
  await page.getByRole("button", { name: "Check site", exact: true }).click();
  await expect(page.getByTestId("site-verdict")).toContainText("On a phishing blocklist");
  await expect(page.getByTestId("site-sources").getByRole("row", { name: /ScamSniffer scam database/ })).toContainText(
    "Listed",
  );
  await expect(page.getByText(/isn't uniswap.org, the real site/)).toBeVisible();
  expect(api).toHaveLength(1);
  const sent = new URL(api[0]!);
  expect(sent.search).toBe("?host=uniswap-claim.netlify.app");
});

test("website check: refuses links that aren't web pages", async ({ page }) => {
  await page.goto("/en/tools/site-checker", { waitUntil: "networkidle" });
  await page.getByRole("textbox", { name: "Website or link" }).fill("javascript:alert(1)");
  await expect(page.getByText("Only website links (http or https) can be checked.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check site", exact: true })).toBeDisabled();
});

test("website check API refuses anything but a bare host", async ({ request }) => {
  const withPath = await request.get("/api/v1/site-check?host=example.com/path");
  expect(withPath.status()).toBe(400);
  const ok = await request.get("/api/v1/site-check?host=example.com");
  expect(ok.status()).toBe(200);
  const body = (await ok.json()) as { ok: boolean; data: { host: string; verdict: string } };
  expect(body.data.host).toBe("example.com");
  expect(["unknown", "caution", "known", "blocked", "lookalike"]).toContain(body.data.verdict);
});
