import type { Page } from "@playwright/test";
import { taxTokenAbi } from "../../src/lib/token-creator/abi.generated";
import { TEST_WALLET, rpc } from "./anvil";
import { createToken } from "./create";
import { ensureConnected, expect, installWallet, test, walletCalls } from "./wallet";

/**
 * Contract Reader, Write tab (step 3) on the local BNB Chain fork: the test wallet writes to a CRYPY tax token it
 * created (its ABI pasted, since the fork's token isn't on Sourcify), to WBNB (a payable call) and to the real USDT
 * contract (where it isn't the owner). Every transaction stays on the local fork.
 */
test.describe.configure({ mode: "serial" });

const USDT = "0x55d398326f99059fF775485246999027B3197955";
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const FRIEND = "0x000000000000000000000000000000000000dEaD";
let token = "";

const wbnbAbi = [
  { type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint8" }] },
];

async function read(to: string, data: string): Promise<bigint> {
  return BigInt(await rpc<string>("eth_call", [{ to, data }, "latest"]));
}
const word = (address: string) => address.slice(2).toLowerCase().padStart(64, "0");
const balanceOf = (t: string, who: string) => read(t, `0x70a08231${word(who)}`);
const allowance = (t: string, owner: string, spender: string) => read(t, `0xdd62ed3e${word(owner)}${word(spender)}`);

/** Opens the Contract Reader on `address`, pastes `abi` and opens the Write tab. */
async function openWithAbi(page: Page, address: string, abi: unknown) {
  await page.goto(`/en/tools/contract-reader`);
  await ensureConnected(page);
  const main = page.getByRole("main");
  await main.getByLabel("Network").selectOption("bsc");
  await main.getByLabel("Contract address").fill(address);
  await main.getByRole("button", { name: "Paste an ABI yourself" }).first().click();
  const paste = page.getByTestId("paste-abi");
  await paste.getByRole("textbox").fill(JSON.stringify(abi));
  await paste.getByRole("button", { name: "Use this ABI" }).click();
  await main.getByRole("tab", { name: /^Write/ }).click();
  await expect(page.getByTestId("contract-writes")).toBeVisible();
}

async function testAndReview(page: Page, card: ReturnType<Page["getByTestId"]>) {
  await card.getByRole("button", { name: "Test and review" }).click();
  const review = page.getByRole("dialog", { name: "Review before you send" });
  await expect(review).toBeVisible({ timeout: 60_000 });
  return review;
}

async function confirmAndWait(page: Page, review: ReturnType<Page["getByRole"]>) {
  await review.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(review.getByTestId("write-sent")).toBeVisible({ timeout: 90_000 });
  await review.getByRole("button", { name: "Close" }).first().click();
}

test.beforeEach(async ({ page }, info) => {
  // Test 7 installs its own wallet, which starts on another network.
  if (!info.title.startsWith("7.")) await installWallet(page);
});

test("1. sends a transfer of a CRYPY tax token in token units, after the review", async ({ page }) => {
  const main = await createToken(page, { name: "Write Test", symbol: "WRT", tax: true });
  const href = (await main.getByRole("link", { name: "Open the token page" }).getAttribute("href")) ?? "";
  token = /0x[0-9a-fA-F]{40}/.exec(href)?.[0] ?? /0x[0-9a-fA-F]{40}/.exec(await main.innerText())?.[0] ?? "";
  expect(token).toMatch(/^0x[0-9a-fA-F]{40}$/);

  await openWithAbi(page, token, taxTokenAbi);
  const card = page.getByTestId("write-transfer");
  await expect(card).toContainText("Normal");
  await card.getByRole("textbox", { name: /^to · address/ }).fill(FRIEND);
  await card.getByRole("textbox", { name: /^value · uint256/ }).fill("1000");
  await expect(card).toContainText("Raw value: 1000000000000000000000");
  const before = await balanceOf(token, FRIEND);
  const review = await testAndReview(page, card);
  // A pasted ABI can't be checked: the red warning comes first.
  await expect(review.getByRole("alert")).toContainText("isn't verified");
  await expect(review.getByTestId("write-summary")).toContainText(`You're about to send 1,000 WRT to ${FRIEND}`);
  await expect(review).toContainText("Test passed");
  await confirmAndWait(page, review);
  expect((await balanceOf(token, FRIEND)) - before).toBe(1_000n * 10n ** 18n);
  expect(await walletCalls(page)).toContain("eth_sendTransaction");
});

test("2. a limited approve needs no tick; an unlimited one does", async ({ page }) => {
  await openWithAbi(page, token, taxTokenAbi);
  const card = page.getByTestId("write-approve");
  await expect(card).toContainText("Gives access");
  await card.getByRole("textbox", { name: /^spender · address/ }).fill(FRIEND);
  await card.getByRole("textbox", { name: /^value · uint256/ }).fill("5");
  let review = await testAndReview(page, card);
  // The dialog keeps focus inside and Escape closes it without sending.
  await expect(review.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(review).toBeHidden();
  review = await testAndReview(page, card);
  await expect(review.getByRole("checkbox")).toHaveCount(0);
  await confirmAndWait(page, review);
  expect(await allowance(token, TEST_WALLET, FRIEND)).toBe(5n * 10n ** 18n);

  await card.getByRole("checkbox", { name: "Unlimited" }).check();
  review = await testAndReview(page, card);
  await expect(review.getByTestId("write-summary")).toContainText("with no limit");
  const confirm = review.getByRole("button", { name: "Confirm in wallet" });
  await expect(confirm).toBeDisabled();
  await review.getByRole("checkbox", { name: "I understand what this does" }).check();
  await confirmAndWait(page, review);
  expect(await allowance(token, TEST_WALLET, FRIEND)).toBe(2n ** 256n - 1n);
});

test("3. a failing test shows the decoded reason and blocks the send", async ({ page }) => {
  await openWithAbi(page, token, taxTokenAbi);
  const card = page.getByTestId("write-transfer");
  await card.getByRole("textbox", { name: /^to · address/ }).fill(FRIEND);
  await card.getByRole("textbox", { name: /^value · uint256/ }).fill("999999999999");
  const sends = (await walletCalls(page)).filter((m) => m === "eth_sendTransaction").length;
  await card.getByRole("button", { name: "Test and review" }).click();
  await expect(card.getByTestId("write-error")).toContainText("The test failed");
  await expect(card.getByTestId("write-error")).toContainText("ERC20InsufficientBalance");
  await expect(page.getByRole("dialog", { name: "Review before you send" })).toHaveCount(0);
  expect((await walletCalls(page)).filter((m) => m === "eth_sendTransaction").length).toBe(sends);
});

test("4. a payable call sends the coin value typed in BNB", async ({ page }) => {
  await openWithAbi(page, WBNB, wbnbAbi);
  const card = page.getByTestId("write-deposit");
  // "Max" keeps some BNB back for the network fee and says so.
  const field = card.getByLabel(/BNB sent with it/);
  await card.getByRole("button", { name: "Max" }).click();
  await expect(card).toContainText("Some BNB kept for the network fee.");
  const native = BigInt(await rpc<string>("eth_getBalance", [TEST_WALLET, "latest"]));
  const typed = BigInt(Math.floor(Number(await field.inputValue()) * 1e6)) * 10n ** 12n;
  expect(typed > 0n && typed < native).toBe(true);
  await field.fill("0.5");
  await expect(card).not.toContainText("Some BNB kept for the network fee.");
  const before = await balanceOf(WBNB, TEST_WALLET);
  const review = await testAndReview(page, card);
  await expect(review).toContainText("BNB sent with it");
  await expect(review).toContainText("0.5");
  await confirmAndWait(page, review);
  expect((await balanceOf(WBNB, TEST_WALLET)) - before).toBe(5n * 10n ** 17n);
});

test("5. owner-only functions of a contract the wallet doesn't own are turned off", async ({ page }) => {
  await page.goto(`/en/tools/contract-reader?chain=bsc&address=${USDT}`);
  await ensureConnected(page);
  await page
    .getByRole("main")
    .getByRole("tab", { name: /^Write/ })
    .click();
  const mint = page.getByTestId("write-mint");
  await expect(mint).toContainText("Owner only", { timeout: 60_000 });
  await expect(mint.getByRole("button", { name: "Test and review" })).toHaveCount(0);
  await expect(page.getByTestId("write-transfer")).toContainText("Normal");
});

test("6. renounceOwnership needs the tick, then the token has no owner", async ({ page }) => {
  await openWithAbi(page, token, taxTokenAbi);
  const card = page.getByTestId("write-renounceOwnership");
  await expect(card).toContainText("Can't be undone");
  const review = await testAndReview(page, card);
  await expect(review).toContainText("This can't be undone");
  await expect(review.getByRole("button", { name: "Confirm in wallet" })).toBeDisabled();
  await review.getByRole("checkbox", { name: "I understand what this does" }).check();
  await confirmAndWait(page, review);
  expect(await read(token, "0x8da5cb5b")).toBe(0n);
});

test("7. a wallet on another network is asked to switch before testing", async ({ page }) => {
  await installWallet(page, { startChainId: "0x1" });
  await openWithAbi(page, token, taxTokenAbi);
  const banner = page.getByTestId("write-wrong-network");
  await expect(banner).toContainText("Your wallet is on another network");
  await expect(page.getByTestId("write-transfer").getByRole("button", { name: "Test and review" })).toBeDisabled();
  await banner.getByRole("button", { name: "Switch to BNB Chain" }).click();
  await expect(banner).toBeHidden();
  expect(await walletCalls(page)).toContain("wallet_switchEthereumChain");
});
