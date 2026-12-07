import { describe, expect, it, vi } from "vitest";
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

describe("Token Creator result page helpers", () => {
  const TOKEN = "0x701a181dc607448d6a8c0c8ae45bdf9a9ca1b0ba";

  it("link to each exchange's own add-liquidity page, testnets included", async () => {
    const { addLiquidityUrl } = await import("@/lib/token-creator/onchain");
    const checksummed = "0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA";
    expect(addLiquidityUrl("bsc-testnet", TOKEN)).toBe(
      `https://pancake.xyz/v2/add/tBNB/${checksummed}?stablePoolType=classic&chain=bscTestnet&persistChain=1`,
    );
    expect(addLiquidityUrl("bsc", TOKEN)).toBe(
      `https://pancakeswap.finance/v2/add/BNB/${checksummed}?chain=bsc&persistChain=1`,
    );
    expect(addLiquidityUrl("sepolia", TOKEN)).toBe(
      `https://app.uniswap.org/positions/create/v2?chain=sepolia&currencyA=NATIVE&currencyB=${checksummed}`,
    );
    expect(addLiquidityUrl("ethereum", TOKEN)).toContain(`currencyB=${checksummed}`);
    expect(addLiquidityUrl("optimism", TOKEN)).toBeNull();
  });

  it("only nudge a verification that is due, so reloading the page sends nothing extra", async () => {
    process.env.PGLITE_DIR = "memory";
    const { verifyIfDue } = await import("@/server/token-creator/verify");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const row = { chain: "bsc-testnet", token: TOKEN, nextTryAt: new Date(Date.now() + 60_000) };
    await verifyIfDue(row as never);
    await verifyIfDue({ ...row, nextTryAt: null } as never);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
