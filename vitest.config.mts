import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` throws outside the React server runtime; tests run plain Node.
      "server-only": fileURLToPath(new URL("./tests/unit/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Many tests start PGlite with the real migrations (CPU-bound, 1–4 s alone). With every core busy (a dev server or
    // a build running at the same time) those went past the 5 s default; they are slow to start, not stuck.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Half the cores, so the machine (and any server running beside the tests) stays responsive.
    maxWorkers: "50%",
  },
});
