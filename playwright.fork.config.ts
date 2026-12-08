import { defineConfig, devices } from "@playwright/test";
import { FORK_URL } from "./tests/e2e-fork/anvil";

/**
 * Browser tests on a local anvil fork of BNB Chain mainnet (pnpm test:e2e:fork): the real pages, a test wallet injected
 * into the browser (tests/e2e-fork/wallet.ts), and CRYPY's server reading the same fork (CRYPY_TEST_FORK_RPC_BSC).
 * Every transaction stays on the local fork; nothing is sent to any real chain and no private key is used.
 * Needs Foundry's anvil and a reachable public BNB Chain RPC (BSC_FORK_RPC_URL, else publicnode). Uses the production
 * build (pnpm build first), on its own port so it never meets the normal e2e server.
 */
const port = 3300;

export default defineConfig({
  testDir: "./tests/e2e-fork",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  // One fork, one wallet: tests change the same chain state, so they run one at a time.
  workers: 1,
  globalSetup: "./tests/e2e-fork/anvil.ts",
  use: {
    baseURL: `http://localhost:${port}`,
    extraHTTPHeaders: { "x-forwarded-for": "203.0.113.90" },
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm start --port ${port}`,
    url: `http://localhost:${port}/en`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PGLITE_DIR: "memory",
      CRYPY_TEST_FORK_RPC_BSC: FORK_URL,
      TOKEN_CREATOR_TESTNETS: "off",
      CRYPY_WORKER_SKIP: "token-checks,health,prices",
      CRYPY_TEST_NO_DAILY_CAPS: "1",
      CRYPY_TEST_PLAN_HEADER: "1",
    },
  },
});
