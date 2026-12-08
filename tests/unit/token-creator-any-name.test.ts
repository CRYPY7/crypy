import { describe, expect, it } from "vitest";
import { exampleForm, validateForm } from "@/lib/token-creator/form";

/**
 * Owner's rule: anyone may create a token with any name, famous ones included. The form checks only what the contract
 * checks (length, characters, spacing); it never blocks a name or symbol because it resembles a known token.
 */
describe("token creator: no famous-name blocking", () => {
  const creator = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
  it.each([
    ["Tether USD", "USDT"],
    ["USD Coin", "USDC"],
    ["Wrapped BNB", "WBNB"],
    ["PancakeSwap Token", "CAKE"],
    ["Bitcoin", "BTC"],
  ])("accepts %s (%s)", (name, symbol) => {
    const issues = validateForm({ ...exampleForm("bsc", "standard"), name, symbol }, creator);
    expect(issues.filter((i) => i.field === "name" || i.field === "symbol")).toEqual([]);
  });

  it("still applies the contract's own name rules", () => {
    const issues = validateForm({ ...exampleForm("bsc", "standard"), name: " Tether" }, creator);
    expect(issues.some((i) => i.field === "name")).toBe(true);
  });
});
