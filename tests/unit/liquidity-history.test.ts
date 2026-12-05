/** F-115: liquidity add/remove summary and the large-removal warning. */
import { describe, expect, it } from "vitest";
import { WINDOW_SECONDS, liquidityHistory } from "@/lib/market/liquidity-history";
import type { LiquidityChange } from "@/lib/market/trades";

const NOW = 1_790_000_000;
const E18 = 10n ** 18n;
const change = (kind: "add" | "remove", quote: bigint, ago: number, n = 1): LiquidityChange => ({
  hash: `0x${n.toString(16).padStart(64, "0")}`,
  block: 1000 - n,
  time: NOW - ago,
  kind,
  base: "1",
  quote: quote.toString(),
  party: "0x" + "a".repeat(40),
});
const full = { complete: true, firstTime: NOW - 100 * 86_400 };

describe("liquidity history", () => {
  it("counts changes and dates the last add and removal", () => {
    const h = liquidityHistory(
      [change("add", 100n * E18, 10 * 86_400, 1), change("remove", 5n * E18, 3600, 2), change("add", E18, 7200, 3)],
      1000n * E18,
      NOW,
      full,
    );
    expect(h).toMatchObject({ adds: 2, removes: 1, lastAdd: NOW - 7200, lastRemove: NOW - 3600, warning: null });
    // Only the last 7 days count toward the window amounts.
    expect([h.added, h.removed]).toEqual([String(E18), String(5n * E18)]);
    expect(h.removedShare).toBeCloseTo(5 / (1000 + 5 - 1), 3);
  });

  it("warns for a large recent removal (rug pull pattern) and a notable one", () => {
    // 900 of 1000 removed: 100 left.
    const large = liquidityHistory([change("remove", 900n * E18, 3600)], 100n * E18, NOW, full);
    expect(large).toMatchObject({ warning: "large-removal", removedShare: 0.9 });
    const notable = liquidityHistory([change("remove", 30n * E18, 3600)], 70n * E18, NOW, full);
    expect(notable).toMatchObject({ warning: "removal", removedShare: 0.3 });
    // Older than the window: dated, never warned about.
    const old = liquidityHistory([change("remove", 900n * E18, WINDOW_SECONDS + 60)], 100n * E18, NOW, full);
    expect(old).toMatchObject({ warning: null, removedShare: null, lastRemove: NOW - WINDOW_SECONDS - 60 });
  });

  it("without a reserve reading there's no share and no warning; says when the history doesn't cover the week", () => {
    const h = liquidityHistory([change("remove", 900n * E18, 3600)], null, NOW, {
      complete: false,
      firstTime: NOW - 86_400,
    });
    expect(h).toMatchObject({ removedShare: null, warning: null, windowCovered: false, coveredFrom: NOW - 86_400 });
    expect(liquidityHistory([], 1n, NOW, { complete: false, firstTime: NOW - 8 * 86_400 }).windowCovered).toBe(true);
  });
});
