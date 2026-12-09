import { describe, expect, it } from "vitest";
import { decodeDay, encodeDay, mergeDay, missingForDay } from "@/lib/portfolio/wallet-days";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);

describe("saved wallet days", () => {
  it("everything is missing for a new day; only new tokens for a saved one", () => {
    expect(missingForDay(undefined, [A, B])).toEqual({ tokens: [A, B], native: true });
    const saved = { checked: new Set(["native", A]), balances: new Map([[A, 5n]]) };
    expect(missingForDay(saved, [A, B])).toEqual({ tokens: [B], native: false });
  });

  it("merging keeps zero balances as checked, and the coin only when the node answered", () => {
    const merged = mergeDay(undefined, { tokens: [A, B], native: true }, { native: null, tokens: new Map([[A, 3n]]) });
    expect([...merged.checked].sort()).toEqual([A, B].sort());
    expect(merged.balances).toEqual(new Map([[A, 3n]]));
    const again = mergeDay(merged, { tokens: [], native: true }, { native: 7n, tokens: new Map() });
    expect(again.checked.has("native")).toBe(true);
    expect(again.balances.get("native")).toBe(7n);
  });

  it("round-trips through the stored text and rejects junk", () => {
    const day = { checked: new Set(["native", A]), balances: new Map([["native", 10n ** 30n]]) };
    expect(decodeDay(encodeDay(day))).toEqual(day);
    expect(decodeDay({ checked: "nope", balances: "{}" })).toBeNull();
    expect(decodeDay({ checked: "[]", balances: '{"x":"-1"}' })!.balances.size).toBe(0);
  });
});
