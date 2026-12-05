import { describe, expect, it } from "vitest";
import { exampleForm, validateForm } from "@/lib/token-creator/form";

const ME = "0x1111111111111111111111111111111111111111";

describe("Token Creator examples", () => {
  it("fill a standard token that passes every check", () => {
    const form = exampleForm("bsc", "standard");
    expect(form).toMatchObject({ chain: "bsc", kind: "standard", name: "Sunrise Coin", symbol: "SUN" });
    expect(validateForm(form, ME)).toEqual([]);
  });

  it("leave the tax wallet empty on purpose, so no sample address can receive anyone's tax", () => {
    const form = exampleForm("bsc-testnet", "tax");
    expect(form.kind).toBe("tax");
    expect(form.taxWallets).toEqual([{ address: "", share: "100" }]);
    expect(validateForm(form, ME).map((issue) => issue.field)).toEqual(["taxWallets"]);
    // Once the user adds their own wallet, the example is a valid tax token.
    const filled = { ...form, taxWallets: [{ address: ME, share: "100" }] };
    expect(validateForm(filled, ME)).toEqual([]);
  });
});
