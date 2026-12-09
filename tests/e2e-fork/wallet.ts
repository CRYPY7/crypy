import { type Page, test as base, expect } from "@playwright/test";
import { FORK_URL, TEST_WALLET } from "./anvil";

/**
 * A test wallet injected into the page (EIP-1193 + EIP-6963), backed by the local anvil fork:
 *  - accounts / chain answers come from here (BNB Chain, anvil's first development account);
 *  - transactions and signatures are forwarded to anvil, which signs for its own development accounts;
 *  - the page's own read-only RPC calls to the public BNB Chain nodes are answered by the fork too, so the page,
 *    the wallet and CRYPY's server (CRYPY_TEST_FORK_RPC_BSC) all see the same chain.
 * Every wallet request is recorded in window.__walletCalls.
 */
/** `startChainId`: the wallet starts on another network (e.g. "0x1") and switches to BNB Chain when asked. */
type WalletOptions = { rejectMethods?: string[]; startChainId?: string };

async function forward(body: string): Promise<string> {
  const response = await fetch(FORK_URL, { method: "POST", headers: { "content-type": "application/json" }, body });
  return response.text();
}

export async function installWallet(page: Page, options: WalletOptions = {}) {
  let chainId = options.startChainId ?? "0x38";
  await page.context().route(/https:\/\/(bsc-rpc\.publicnode\.com|bsc-dataseed\.bnbchain\.org)\//, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.fulfill({ status: 204 });
    route.fulfill({ status: 200, contentType: "application/json", body: await forward(request.postData() ?? "") });
  });
  await page.exposeFunction("__crypyWallet", async (method: string, params: unknown[]) => {
    if (options.rejectMethods?.includes(method))
      return { error: { code: 4001, message: "User rejected the request." } };
    switch (method) {
      case "eth_requestAccounts":
      case "eth_accounts":
        return { result: [TEST_WALLET] };
      case "eth_chainId":
        return { result: chainId };
      case "net_version":
        return { result: String(Number(chainId)) };
      case "wallet_switchEthereumChain": {
        const id = String((params?.[0] as { chainId?: string })?.chainId ?? "").toLowerCase();
        if (id === "0x38") chainId = "0x38";
        return id === "0x38"
          ? { result: null }
          : { error: { code: 4902, message: "This test wallet only knows BNB Chain." } };
      }
      case "wallet_addEthereumChain":
        return { result: null };
      case "wallet_watchAsset":
        return { result: true };
      case "wallet_requestPermissions":
      case "wallet_getPermissions":
        return { result: [{ parentCapability: "eth_accounts" }] };
      case "wallet_getCapabilities":
      case "wallet_sendCalls":
        return { error: { code: 4200, message: "Not supported by this wallet." } };
      default: {
        const json = JSON.parse(
          await forward(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] })),
        ) as { result?: unknown; error?: { code: number; message: string } };
        return json.error ? { error: json.error } : { result: json.result ?? null };
      }
    }
  });
  await page.addInitScript(
    ([account, startChain]) => {
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const calls: { method: string; params?: unknown }[] = [];
      (window as unknown as { __walletCalls: unknown[] }).__walletCalls = calls;
      const call = (
        window as unknown as {
          __crypyWallet: (
            m: string,
            p: unknown,
          ) => Promise<{ result?: unknown; error?: { code: number; message: string } }>;
        }
      ).__crypyWallet;
      const provider = {
        isMetaMask: false,
        isCrypyTestWallet: true,
        selectedAddress: account,
        chainId: startChain,
        async request(args: { method: string; params?: unknown }) {
          calls.push({ method: args.method, params: args.params });
          const answer = await call(args.method, args.params ?? []);
          if (answer.error) throw Object.assign(new Error(answer.error.message), { code: answer.error.code });
          if (args.method === "wallet_switchEthereumChain" && provider.chainId !== "0x38") {
            provider.chainId = "0x38";
            for (const listener of listeners.get("chainChanged") ?? []) listener("0x38");
          }
          return answer.result;
        },
        on(event: string, listener: (...args: unknown[]) => void) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(listener);
          return provider;
        },
        removeListener(event: string, listener: (...args: unknown[]) => void) {
          listeners.get(event)?.delete(listener);
          return provider;
        },
      };
      (window as unknown as { ethereum: unknown }).ethereum = provider;
      const info = {
        uuid: "6a1d3c52-6d4f-4c1e-9c43-0c2a5e7f0001",
        name: "Test Wallet",
        icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8' fill='%23888'/%3E%3C/svg%3E",
        rdns: "org.crypy.testwallet",
      };
      const announce = () =>
        window.dispatchEvent(
          new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }),
        );
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    [TEST_WALLET, options.startChainId ?? "0x38"] as const,
  );
}

/**
 * After a "Connect wallet" click: picks the test wallet in the dialog (or finds it already connected), then closes
 * the dialog.
 */
export async function pickTestWallet(page: Page) {
  const picker = page.getByRole("dialog", { name: "Connect a wallet" }).getByRole("button", { name: /Test Wallet/ });
  const connected = page.getByRole("dialog", { name: "Connected" });
  await expect(picker.or(connected)).toBeVisible();
  // The dialog may switch to "Connected" by itself (the wallet reconnects) while the picker is being clicked.
  if (await picker.isVisible()) await picker.click({ timeout: 5_000 }).catch(() => undefined);
  await expect(connected).toBeVisible();
  await connected.getByRole("button", { name: "Close" }).click();
  await expect(connected).toBeHidden();
}

/** Waits for the header's wallet button, and connects the test wallet unless it already is (reconnects on load). */
export async function ensureConnected(page: Page) {
  const header = page.getByRole("banner");
  const connect = header.getByRole("button", { name: "Connect wallet" });
  const connected = header.getByRole("button", { name: /0xf39F/i });
  await expect(connect.or(connected).first()).toBeVisible();
  // A returning wallet reconnects by itself a moment after the page loads.
  await expect(connected)
    .toBeVisible({ timeout: 5_000 })
    .catch(() => undefined);
  if (await connected.isVisible()) return;
  await connect.click();
  await pickTestWallet(page);
  await expect(connected).toBeVisible();
}

/** Opens the header's wallet dialog and connects the test wallet. */
export async function connectWallet(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).first().click();
  await pickTestWallet(page);
}

export async function walletCalls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ((window as unknown as { __walletCalls: { method: string }[] }).__walletCalls ?? []).map((c) => c.method),
  );
}

export const test = base;
export { expect };
