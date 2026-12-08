import { describe, expect, it } from "vitest";
import { buyerChecks } from "@/lib/token-creator/buyers";
import { exampleForm } from "@/lib/token-creator/form";
import { templatePowers } from "@/server/token-creator/scanner-view";

const levels = (checks: ReturnType<typeof buyerChecks>) => Object.fromEntries(checks.map((c) => [c.id, c.severity]));

describe("What buyers will see", () => {
  const powers = templatePowers();

  it("finds the template powers by the scanner's own source analysis", () => {
    expect(powers.standard).toEqual(["mint"]);
    expect([...powers.tax].sort()).toEqual(["cooldown", "fees", "limits", "mint", "pause"]);
  });

  it("a tax token with an owner shows the template's owner limits and why buying waits for trading to open", () => {
    const form = {
      ...exampleForm("bsc", "tax"),
      owner: "me" as const,
      buyTax: "2",
      sellTax: "2",
      transferTax: "0",
      maxWallet: "2",
      cooldown: "0",
    };
    const checks = buyerChecks(form, powers.tax);
    expect(levels(checks)).toMatchObject({
      "power.cooldown": null,
      buy: "medium",
      "power.mint": null,
      "power.fees": "low",
      "power.limits": "low",
      "power.pause": "low",
      owner: "low",
      buyTax: "low",
      sellTax: "low",
      transferTax: null,
    });
    expect(checks.find((c) => c.id === "buy")?.untilOpen).toBe(true);
    expect(checks[0]?.severity).toBe("medium");
    expect(checks.at(-1)?.severity).toBeNull();
  });

  it("uses the scanner's tax bands: high over 10%, any transfer tax at least medium", () => {
    const form = { ...exampleForm("bsc", "tax"), owner: "none" as const, buyTax: "12", sellTax: "5", transferTax: "1" };
    const byId = levels(buyerChecks(form, powers.tax));
    expect(byId.buyTax).toBe("high");
    expect(byId.transferTax).toBe("medium");
    expect(buyerChecks(form, powers.tax).find((c) => c.id === "buyTax")?.values).toEqual({ tax: "12%" });
  });

  it("without an owner nobody can use any owner setting: every power passes, and no buy failure is shown", () => {
    const form = { ...exampleForm("bsc", "tax"), owner: "none" as const };
    const checks = buyerChecks(form, powers.tax);
    expect(checks.some((c) => c.id === "buy")).toBe(false);
    expect(levels(checks).owner).toBeNull();
    for (const c of checks.filter((c) => c.id.startsWith("power.")))
      expect(c).toMatchObject({ severity: null, template: true, ownerless: true });
  });

  it("a fixed-supply standard token without an owner never says the owner can mint (owner's screenshot)", () => {
    const checks = buyerChecks({ ...exampleForm("bsc", "standard"), owner: "none" }, powers.standard);
    expect(checks.find((c) => c.id === "power.mint")).toMatchObject({ severity: null, ownerless: true });
    expect(checks.every((c) => c.severity === null)).toBe(true);
  });

  it("a standard token lists no taxes above zero and never a verdict", () => {
    const checks = buyerChecks({ ...exampleForm("bsc", "standard"), owner: "none" }, powers.standard);
    expect(checks.map((c) => c.id).sort()).toEqual(["buyTax", "owner", "power.mint", "sellTax"]);
    expect(checks.every((c) => !c.id.includes("safe"))).toBe(true);
  });
});
