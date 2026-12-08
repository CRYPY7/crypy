/**
 * Precise findings for confirmed CRYPY Token Creator templates: the scanner rule (evaluate + template.ts), the gate that
 * confirms a token (factory event AND template code, so a lookalike gets the general findings), and the step-3 preview.
 */
import { describe, expect, it, vi } from "vitest";
import { evaluate } from "@/lib/security/evaluate";
import type { PowerFact, TemplateFacts, TokenSecurityFacts } from "@/lib/security/types";
import { buyerChecks, templateFactsOf } from "@/lib/token-creator/buyers";
import { exampleForm } from "@/lib/token-creator/form";
import templates from "@/server/token-creator/templates.generated.json";

const OWNER = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x2222222222222222222222222222222222222222";
const LOOKALIKE = "0x3333333333333333333333333333333333333333";
const UNKNOWN = "0x4444444444444444444444444444444444444444";
const E18 = 10n ** 18n;

// The confirmation gate's inputs: a configured factory, the saved TokenCreated event and the token's code.
const tax = templates.templates.CRYPY_TAX_V1;
const lookalikeCode = (() => {
  // One byte changed outside the constructor-set ranges: same length, different behaviour.
  const code = tax.runtime.replace(/^0x/, "");
  const at = 4;
  const flipped = ((parseInt(code.slice(at, at + 2), 16) + 1) % 256).toString(16).padStart(2, "0");
  return `0x${code.slice(0, at)}${flipped}${code.slice(at + 2)}`;
})();
const codeOf: Record<string, string> = { [TOKEN]: tax.runtime, [LOOKALIKE]: lookalikeCode };
const state: Record<string, unknown> = {
  cap: 1_000_000n * E18,
  totalMinted: 1_000_000n * E18,
  buyTaxBps: 200,
  sellTaxBps: 300,
  transferTaxBps: 0,
  MAX_BUY_TAX_BPS: 1000,
  MAX_SELL_TAX_BPS: 1000,
  MAX_TRANSFER_TAX_BPS: 500,
  maxTx: 2n ** 256n - 1n,
  maxWallet: 20_000n * E18,
  cooldown: 30,
  MAX_COOLDOWN: 60,
  tradingOpen: false,
  autoOpenAt: 1_790_000_000n,
  initialSupply: 1_000_000n * E18,
  burnable: true,
};
vi.mock("@/config/token-creator", async (original) => ({
  ...(await original<typeof import("@/config/token-creator")>()),
  configuredFactories: () => [{ chain: "bsc", kind: "tax", address: OWNER, fromBlock: 1 }],
}));
vi.mock("@/server/token-creator/store", () => ({
  findCreated: async (_chain: string, token: string) =>
    token === UNKNOWN ? null : { token, kind: "tax", txHash: `0x${"ab".repeat(32)}` },
}));
vi.mock("@/server/token-creator/networks", () => ({
  tcChain: (key: string) => (key === "bsc" ? { key: "bsc" } : null),
  tcClient: () => ({
    getCode: async ({ address }: { address: string }) => codeOf[address] ?? "0x",
    multicall: async ({ contracts }: { contracts: { functionName: string }[] }) =>
      contracts.map((c) => state[c.functionName]),
  }),
}));
const { crypyTemplateFacts } = await import("@/server/token-creator/made-with");

function facts(over: Partial<TokenSecurityFacts> = {}): TokenSecurityFacts {
  return {
    chain: "bsc",
    address: TOKEN,
    block: "1",
    checkedAt: 1_790_000_000_000,
    token: { name: "Sunrise", symbol: "SUN", decimals: 18, totalSupply: "1" },
    priceUsd: 500,
    trade: {
      outcome: "buy-failed",
      venue: { dex: "PancakeSwap v2", protocol: "uniswap-v2", pool: OWNER, router: OWNER, via: null },
      amountIn: "1",
      nativeSymbol: "BNB",
      buyTax: null,
      sellTax: null,
      transferTax: null,
      reason: "TradingNotOpen()",
    },
    owner: { owner: OWNER, renounced: false, ownerIsContract: false, roleBased: false },
    powers: (["mint", "fees", "limits", "cooldown", "pause"] as const).map((power): PowerFact => ({
      power,
      functions: [`${power}()`],
      basis: "source",
    })),
    proxy: { kind: null, implementation: null, admin: null },
    pools: [],
    source: { status: "verified", provider: "Sourcify" },
    external: null,
    externalStatus: "unavailable",
    ...over,
  };
}

const level = (report: ReturnType<typeof evaluate>, id: string) => {
  const c = report.checks.find((x) => x.id === id);
  return c ? (c.status === "risk" ? c.severity : c.status) : undefined;
};

describe("confirming a CRYPY template", () => {
  it("reads the limits and settings of a token whose factory event and code both match", async () => {
    const tpl = await crypyTemplateFacts("bsc", TOKEN);
    expect(tpl).toMatchObject({
      kind: "tax",
      cap: String(1_000_000n * E18),
      tax: { buyBps: 200, sellBps: 300, maxBuyBps: 1000, maxTx: null, cooldown: 30, tradingOpen: false },
    });
  });

  it("gives nothing for lookalike code, an unknown token or a network without a factory", async () => {
    expect(await crypyTemplateFacts("bsc", LOOKALIKE)).toBeNull();
    expect(await crypyTemplateFacts("bsc", UNKNOWN)).toBeNull();
    expect(await crypyTemplateFacts("eth", TOKEN)).toBeNull();
  });
});

describe("scanner findings for a confirmed template", () => {
  const tpl = (): TemplateFacts => ({
    kind: "tax",
    cap: String(1_500_000n * E18),
    totalMinted: String(1_000_000n * E18),
    tax: {
      buyBps: 200,
      sellBps: 300,
      transferBps: 0,
      maxBuyBps: 1000,
      maxSellBps: 1000,
      maxTransferBps: 500,
      maxTx: null,
      maxWallet: String(20_000n * E18),
      cooldown: 30,
      maxCooldown: 60,
      tradingOpen: false,
      autoOpenAt: 1_790_000_000,
    },
  });

  it("replaces the general owner findings with the code's limits and current values, at Medium or Low", () => {
    const report = evaluate(facts({ template: tpl() }));
    expect(level(report, "power.mint")).toBe("medium");
    expect(level(report, "power.fees")).toBe("low");
    expect(level(report, "power.limits")).toBe("low");
    expect(level(report, "power.cooldown")).toBe("low");
    expect(level(report, "power.pause")).toBe("low");
    expect(report.checks.find((c) => c.id === "power.mint")?.values).toMatchObject({
      left: "500,000",
      cap: "1,500,000",
    });
    expect(report.checks.find((c) => c.id === "power.fees")?.values).toMatchObject({
      buy: "2%",
      sell: "3%",
      maxTransfer: "5%",
    });
    expect(report.checks.find((c) => c.id === "power.limits")?.values).toMatchObject({
      maxTx: "none",
      maxWallet: "20,000",
    });
    // The failed test buy is explained: trading isn't open yet, with the date it opens by itself.
    const buy = report.checks.find((c) => c.id === "buy")!;
    expect(buy).toMatchObject({ severity: "medium", values: { state: "templateClosed", date: 1_790_000_000 } });
    // The owner itself is still a finding while it exists; no verdict either way.
    expect(level(report, "owner")).toBe("low");
    expect(report.checks.filter((c) => c.group === "owner" && c.severity === "high")).toHaveLength(0);
  });

  it("shows open trading and a reached cap as passed checks, never dropping the owner finding", () => {
    const t = tpl();
    t.cap = t.totalMinted;
    t.tax!.tradingOpen = true;
    const report = evaluate(
      facts({ template: t, trade: { ...facts().trade, outcome: "ok", buyTax: 0.02, sellTax: 0.03, transferTax: 0 } }),
    );
    expect(level(report, "power.mint")).toBe("pass");
    expect(level(report, "power.pause")).toBe("pass");
    expect(level(report, "owner")).toBe("low");
    expect(report.checks.filter((c) => c.id.startsWith("power."))).toHaveLength(5);
  });

  it("steps down one level when the owner is a contract, like every owner power", () => {
    const report = evaluate(
      facts({ template: tpl(), owner: { owner: OWNER, renounced: false, ownerIsContract: true, roleBased: false } }),
    );
    expect(level(report, "power.mint")).toBe("low");
  });

  it("leaves every other token to the general rule; a template without an active owner passes its owner powers", () => {
    const plain = evaluate(facts());
    expect(level(plain, "power.mint")).toBe("high");
    expect(level(plain, "power.fees")).toBe("high");
    expect(plain.checks.find((c) => c.id === "buy")?.severity).toBe("high");
    expect(plain.checks.some((c) => c.values?.template)).toBe(false);
    const renounced = evaluate(
      facts({ template: tpl(), owner: { owner: OWNER, renounced: true, ownerIsContract: false, roleBased: false } }),
    );
    // The code is CRYPY's template, whose owner-only functions check the owner: with none, nobody can use them.
    for (const p of ["mint", "fees", "limits", "cooldown", "pause"]) {
      expect(level(renounced, `power.${p}`)).toBe("pass");
      expect(renounced.checks.find((c) => c.id === `power.${p}`)?.values).toMatchObject({ state: "ownerless" });
    }
    const neverOwned = evaluate(
      facts({ template: tpl(), owner: { owner: null, renounced: false, ownerIsContract: false, roleBased: false } }),
    );
    expect(level(neverOwned, "power.mint")).toBe("pass");
    // Without the template confirmation a renounced owner stays "low" (other ways in can't be ruled out).
    const plainRenounced = evaluate(
      facts({ owner: { owner: OWNER, renounced: true, ownerIsContract: false, roleBased: false } }),
    );
    expect(level(plainRenounced, "power.mint")).toBe("low");
    // Role-based access isn't affected by the owner: the general rule.
    const roles = evaluate(
      facts({ template: tpl(), owner: { owner: OWNER, renounced: true, ownerIsContract: false, roleBased: true } }),
    );
    expect(level(roles, "power.mint")).not.toBe("pass");
  });

  it("doesn't touch the outside provider's answers or the comparison", () => {
    const external = {
      provider: "GoPlus",
      fetchedAt: 1,
      honeypot: false,
      buyTax: 0.02,
      sellTax: 0.03,
      mintable: true,
      proxy: false,
      blacklist: false,
      openSource: true,
      ownerRenounced: false,
      creator: null,
      holders: null,
    };
    const withTpl = evaluate(facts({ template: tpl(), external, externalStatus: "ok" }));
    const without = evaluate(facts({ external, externalStatus: "ok" }));
    expect(withTpl.facts.external).toEqual(external);
    expect(withTpl.comparison).toEqual(without.comparison);
  });
});

describe("step 3 preview uses the same rule", () => {
  // Every template and option the form offers: the preview's power and owner rows equal the real scanner's.
  const combos = [
    ...(["none", "me"] as const).flatMap((owner) =>
      (["fixed", "capped"] as const).map((supplyType) => ({
        kind: "standard" as const,
        owner,
        supplyType,
        taxes: "0",
      })),
    ),
    ...(["none", "me"] as const).flatMap((owner) =>
      (["fixed", "capped"] as const).flatMap((supplyType) =>
        ["0", "3"].map((taxes) => ({ kind: "tax" as const, owner, supplyType, taxes })),
      ),
    ),
  ];
  it.each(combos)("matches the scanner: %o", ({ kind, owner, supplyType, taxes }) => {
    const form = {
      ...exampleForm("bsc", kind),
      owner,
      supplyType,
      cap: supplyType === "capped" ? "1500000" : "",
      buyTax: taxes,
      sellTax: taxes,
      transferTax: "0",
      maxTx: "",
      maxWallet: kind === "tax" && taxes !== "0" ? "2" : "",
      cooldown: "0",
    };
    const powerList: ("mint" | "fees" | "limits" | "cooldown" | "pause")[] =
      kind === "standard" ? ["mint"] : ["mint", "fees", "limits", "cooldown", "pause"];
    const preview = buyerChecks(form, powerList);
    const report = evaluate(
      facts({
        template: templateFactsOf(form),
        owner: { owner: owner === "me" ? OWNER : null, renounced: false, ownerIsContract: false, roleBased: false },
        powers: powerList.map((power): PowerFact => ({ power, functions: [`${power}()`], basis: "source" })),
      }),
    );
    for (const id of ["owner", ...powerList.map((p) => `power.${p}`)]) {
      const ours = preview.find((c) => c.id === id);
      const scanner = report.checks.find((c) => c.id === id);
      expect(ours, id).toBeDefined();
      expect(scanner, id).toBeDefined();
      expect(ours!.severity, id).toBe(scanner!.status === "pass" ? null : scanner!.severity);
    }
  });

  it("a tax token with an owner shows the template wording at the same levels", () => {
    const form = { ...exampleForm("bsc", "tax"), owner: "me" as const, buyTax: "2", sellTax: "2", transferTax: "0" };
    const checks = buyerChecks(form, ["mint", "pause", "cooldown", "limits", "fees"]);
    const of = (id: string) => checks.find((c) => c.id === id);
    expect(of("buy")).toMatchObject({ severity: "medium", template: true, untilOpen: true });
    expect(of("power.fees")).toMatchObject({ severity: "low", template: true, values: { buy: "2%", sell: "2%" } });
    expect(of("power.pause")?.severity).toBe("low");
    // A fixed supply: the mint function exists, but the cap is already reached.
    expect(of("power.mint")).toMatchObject({ severity: null, template: true });
    expect(checks.some((c) => c.severity === "high")).toBe(false);
  });
});
