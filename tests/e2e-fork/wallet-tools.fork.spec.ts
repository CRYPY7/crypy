import { decodeFunctionResult, encodeFunctionData, erc20Abi } from "viem";
import { configuredLocks } from "@/config/token-creator";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { TEST_WALLET, rpc } from "./anvil";
import { createToken } from "./create";
import { ensureConnected, expect, installWallet, test, walletCalls } from "./wallet";

/**
 * Wallet tools other than the creator journey, with real transactions on the local BNB Chain fork:
 * revoke an approval, sign in (a free signed message), and make a lock longer.
 */

test.beforeEach(async ({ page }) => {
  await installWallet(page);
});

async function allowance(token: string, spender: string): Promise<bigint> {
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: "allowance",
    args: [TEST_WALLET, spender as `0x${string}`],
  });
  return BigInt(await rpc<string>("eth_call", [{ to: token, data }, "latest"]));
}

test("revokes an approval listed on the page; the chain reads 0 afterwards", async ({ page }) => {
  // The test wallet (anvil's public development account) has real approvals on BNB Chain that GoPlus lists; on the
  // fork, CRYPY revokes one of them for real and the chain is read back. (The fork is too slow for CRYPY's per-token
  // balance reads, so balances show as unreadable here; the normal e2e suite covers them on the live chains.)
  await page.goto(`/en/address/${TEST_WALLET}/approvals?chains=bsc`);
  await ensureConnected(page);
  const main = page.locator("#main");
  await expect(async () => {
    const again = main.getByRole("button", { name: "Try again" });
    if (await again.isVisible()) await again.click();
    await expect(main.getByRole("heading", { name: "Approvals on this wallet" })).toBeVisible({ timeout: 30_000 });
  }).toPass({ timeout: 150_000 });
  const row = main.locator("li", { has: page.getByRole("button", { name: "Revoke" }) }).first();
  const token = /0x[0-9a-fA-F]{40}/.exec(
    (await row.locator('a[href*="/token/bsc/"]').first().getAttribute("href")) ?? "",
  )![0];
  const spender = /0x[0-9a-fA-F]{40}/.exec(
    (await row.locator('a[href*="/address/"]').first().getAttribute("href")) ?? "",
  )![0];
  expect(await allowance(token, spender)).toBeGreaterThan(0n);

  await row.getByRole("button", { name: "Revoke" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Open my wallet to revoke" }).click();
  await expect(dialog.getByText("Revoked").first()).toBeVisible({ timeout: 90_000 });
  expect(await allowance(token, spender)).toBe(0n);
  const sent = (await walletCalls(page)).filter((m) => m === "eth_sendTransaction");
  expect(sent).toHaveLength(1);
  await page.screenshot({ path: "test-results/tools-revoke.png", fullPage: true });
});

test("signs in from Plan and usage with a free signed message, never a transaction", async ({ page }) => {
  await page.goto("/en/account");
  await ensureConnected(page);
  const main = page.locator("#main");
  await main.getByRole("button", { name: "Sign in", exact: true }).first().click();
  // The first database use on a fresh test server can take a while: wait for the real outcome, not the waiting state.
  await expect.poll(async () => walletCalls(page), { timeout: 90_000 }).toContain("personal_sign");
  await expect(main.getByRole("heading", { name: "Sign in with your wallet" })).toHaveCount(0, { timeout: 90_000 });
  const calls = await walletCalls(page);
  expect(calls).toContain("personal_sign");
  expect(calls).not.toContain("eth_sendTransaction");
  await page.screenshot({ path: "test-results/tools-sign-in.png", fullPage: true });
});

test("locks tokens, then makes the lock longer from the lock page", async ({ page }) => {
  await createToken(page, { name: "Lock Test", symbol: "LKT" });
  const token = /0x[0-9a-fA-F]{40}/.exec(
    (await page.getByRole("link", { name: "Open the token page" }).getAttribute("href")) ?? "",
  )?.[0];
  expect(token).toBeTruthy();

  await page.goto(`/en/token-lock/new?chain=bsc&token=${token}`);
  await ensureConnected(page);
  const main = page.locator("#main");
  await main.getByLabel("Amount to lock").fill("1000");
  await main.getByRole("button", { name: "All at once" }).click();
  await main.getByRole("button", { name: "1 year" }).click();
  await main.getByTestId("tl-lock").click();
  await page.waitForURL(/\/en\/token-lock\/bsc\/\d+/, { timeout: 120_000 });
  await expect(main.getByRole("button", { name: "Nothing unlocked yet" })).toBeDisabled();

  await main.getByRole("button", { name: "Make lock longer" }).click();
  const panel = main.locator("div", { has: page.getByRole("heading", { name: "Make the lock longer" }) }).last();
  const later = new Date(Date.now() + 2 * 365 * 86_400_000).toISOString().slice(0, 10);
  await panel.getByLabel("Unlock date").fill(later);
  await panel.getByRole("button", { name: "Make longer" }).click();
  await expect(page.getByText("Done. The page shows the new state in a moment.")).toBeVisible({ timeout: 90_000 });
  // The chain has the new date...
  const id = BigInt(/\/(\d+)$/.exec(new URL(page.url()).pathname)![1]!);
  const lockAddress = configuredLocks().find((l) => l.chain === "bsc")!.address;
  const raw = await rpc<`0x${string}`>("eth_call", [
    { to: lockAddress, data: encodeFunctionData({ abi: lockAbi, functionName: "getLock", args: [id] }) },
    "latest",
  ]);
  const onChain = decodeFunctionResult({ abi: lockAbi, functionName: "getLock", data: raw });
  expect(new Date(Number(onChain.endTime) * 1000).toISOString().slice(0, 10)).toBe(later);
  // ...and so does the page.
  const year = later.slice(0, 4);
  await expect(async () => {
    await page.reload();
    await expect(main.getByText(new RegExp(`\\w{3} \\d+, ${year}`)).first()).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await page.screenshot({ path: "test-results/tools-lock-extend.png", fullPage: true });
});
