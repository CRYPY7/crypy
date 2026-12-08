import { type ChildProcess, spawn } from "node:child_process";

/**
 * Global setup of the fork browser tests (playwright.fork.config.ts): a local anvil copy of BNB Chain mainnet.
 * Nothing is ever sent to the real chain: anvil reads the real state once, lazily, and every transaction stays local.
 * The test wallet is anvil's first built-in development account, which anvil itself signs for (no key is used here).
 */
export const FORK_PORT = 8546;
export const FORK_URL = `http://127.0.0.1:${FORK_PORT}`;
/** anvil's first development account (public, test-only; funded with 10,000 BNB on the fork). */
export const TEST_WALLET = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const UPSTREAM = process.env.BSC_FORK_RPC_URL ?? "https://bsc-rpc.publicnode.com";

export async function rpc<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
  const response = await fetch(FORK_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = (await response.json()) as { result?: T; error?: { message: string } };
  if (json.error) throw new Error(`${method}: ${json.error.message}`);
  return json.result as T;
}

async function ready(): Promise<boolean> {
  try {
    return (await rpc<string>("eth_chainId")) === "0x38";
  } catch {
    return false;
  }
}

export default async function globalSetup() {
  if (await ready()) return; // one already running (a previous run, or started by hand)
  const anvil: ChildProcess = spawn(
    "anvil",
    [
      "--fork-url",
      UPSTREAM,
      "--chain-id",
      "56",
      "--port",
      String(FORK_PORT),
      "--silent",
      "--fork-retry-backoff",
      "1000",
    ],
    { stdio: "ignore" },
  );
  for (let i = 0; i < 60; i++) {
    if (await ready()) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!(await ready())) throw new Error("anvil didn't start (is Foundry installed and the upstream RPC reachable?)");
  return async () => {
    anvil.kill();
  };
}
