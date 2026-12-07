import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Fork tests (pnpm test:fork): start a local anvil copy of a mainnet (nothing is sent to any chain) and run CRYPY's
 * own transaction builders against the real exchange contracts. Needs Foundry's anvil and internet access to a
 * public RPC; skipped otherwise. Kept out of `pnpm test`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/unit/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/fork/**/*.fork.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
