/**
 * Batch Scanner ENS names on real Ethereum nodes. Run with: LIVE=1 pnpm test tests/unit/batch-ens-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { ensNames } from "@/server/batch-scan/ens";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";

describe.skipIf(!live)("batch ENS names (live)", { timeout: 60_000 }, () => {
  it("reads primary names for many wallets in one go", async () => {
    const names = await ensNames([
      "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      "0x000000000000000000000000000000000000dEaD",
      "0x225f137127d9067788314bc7fcc1f36746a3c3B5",
    ]);
    expect(names["0xd8da6bf26964af9d7eed9e03e53415d37aa96045"]).toBe("vitalik.eth");
    expect(names["0x000000000000000000000000000000000000dead"]).toBeNull();
    expect(Object.keys(names)).toHaveLength(3);
  });
});
