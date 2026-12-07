import { describe, expect, it } from "vitest";
import {
  MAX_FAVOURITE_TOOLS,
  MAX_RECENT_TOOLS,
  parseToolPrefs,
  withFavourite,
  withRecent,
} from "@/components/recent/tool-prefs";

describe("favourite and recent tools (F-283)", () => {
  it("reads only well-formed tool ids, without duplicates, and survives broken storage", () => {
    expect(parseToolPrefs('{"favourites":["gas-tracker","gas-tracker","<b>x</b>",5],"recent":"no"}')).toEqual({
      favourites: ["gas-tracker"],
      recent: [],
    });
    expect(parseToolPrefs("{bad json")).toEqual({ favourites: [], recent: [] });
    expect(parseToolPrefs(null)).toEqual({ favourites: [], recent: [] });
  });

  it("keeps recent tools newest first, capped", () => {
    let p = parseToolPrefs(null);
    for (let i = 0; i < MAX_RECENT_TOOLS + 3; i++) p = withRecent(p, `tool-${i}`);
    p = withRecent(p, "tool-5");
    expect(p.recent[0]).toBe("tool-5");
    expect(p.recent).toHaveLength(MAX_RECENT_TOOLS);
    expect(new Set(p.recent).size).toBe(p.recent.length);
  });

  it("adds and removes favourites, capped", () => {
    let p = withFavourite(parseToolPrefs(null), "keccak-hash", true);
    p = withFavourite(p, "gas-tracker", true);
    expect(p.favourites).toEqual(["keccak-hash", "gas-tracker"]);
    expect(withFavourite(p, "keccak-hash", false).favourites).toEqual(["gas-tracker"]);
    for (let i = 0; i < MAX_FAVOURITE_TOOLS + 2; i++) p = withFavourite(p, `t-${i}`, true);
    expect(p.favourites).toHaveLength(MAX_FAVOURITE_TOOLS);
    expect(withFavourite(p, "../evil", true)).toBe(p);
  });
});
