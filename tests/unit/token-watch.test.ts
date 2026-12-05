/** F-221 token watchlist in the browser: the saved list, starring, and the 24-hour change. */
import { describe, expect, it } from "vitest";
import { TOKEN_WATCH_MAX, change, isWatched, parseWatched, toggleWatched } from "@/lib/token-watch/list";

const A = "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82";
const B = "0x6982508145454ce325ddbe47a25d4ec3d2311933";

describe("token watchlist", () => {
  it("reads a saved list and drops anything malformed or repeated", () => {
    const raw = JSON.stringify([
      { chain: "bsc", address: A.toUpperCase().replace("0X", "0x"), symbol: "CAKE<script>", addedAt: 1 },
      { chain: "bsc", address: A, symbol: "dup" },
      { chain: "ethereum", address: "0x123" },
      { chain: "BAD CHAIN", address: B },
      "junk",
      null,
      { chain: "ethereum", address: B, symbol: 42 },
    ]);
    expect(parseWatched(raw)).toEqual([
      { chain: "bsc", address: A, symbol: "CAKEscript", addedAt: 1 },
      { chain: "ethereum", address: B, symbol: "", addedAt: 0 },
    ]);
    expect(parseWatched("{not json")).toEqual([]);
    expect(parseWatched('{"a":1}')).toEqual([]);
    expect(parseWatched(null)).toEqual([]);
  });

  it("stars and unstars, newest first, and refuses past the limit", () => {
    let { list } = toggleWatched([], { chain: "bsc", address: A, symbol: "CAKE" }, 5);
    ({ list } = toggleWatched(
      list,
      { chain: "ethereum", address: B.toUpperCase().replace("0X", "0x"), symbol: "PEPE" },
      6,
    ));
    expect(list.map((t) => t.symbol)).toEqual(["PEPE", "CAKE"]);
    expect(isWatched(list, "ethereum", B)).toBe(true);
    ({ list } = toggleWatched(list, { chain: "bsc", address: A, symbol: "CAKE" }, 7));
    expect(isWatched(list, "bsc", A)).toBe(false);
    const full = Array.from({ length: TOKEN_WATCH_MAX }, (_, i) => ({
      chain: "bsc",
      address: `0x${(i + 1).toString(16).padStart(40, "0")}`,
      symbol: "",
      addedAt: 0,
    }));
    const r = toggleWatched(full, { chain: "bsc", address: A, symbol: "CAKE" }, 8);
    expect(r.full).toBe(true);
    expect(r.list).toHaveLength(TOKEN_WATCH_MAX);
  });

  it("24-hour change", () => {
    expect(change(110, 100)).toBeCloseTo(0.1);
    expect(change(90, 100)).toBeCloseTo(-0.1);
    expect(change(null, 100)).toBeNull();
    expect(change(1, 0)).toBeNull();
  });
});
