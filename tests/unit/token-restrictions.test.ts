/** F-053 transfer restrictions: evidence per kind, states, GoPlus fields, whitelist detection and texts. */
import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { toFunctionSelector } from "viem";
import messages from "../../messages/en.json";
import goplus from "../fixtures/goplus-cake.json";
import { evidenceText } from "@/components/entity/token-security";
import { evaluate } from "@/lib/security/evaluate";
import { type Restriction, transferRestrictions } from "@/lib/security/restrictions";
import type { ExternalFacts, TokenSecurityFacts } from "@/lib/security/types";
import { powersIn } from "@/server/chains/evm/security/bytecode";
import { powersFromSource } from "@/server/chains/evm/security/source";
import { parseGoPlus } from "@/server/security/external";

const A = "0x1111111111111111111111111111111111111111";
function facts(over: Partial<TokenSecurityFacts> = {}): TokenSecurityFacts {
  return {
    chain: "bsc",
    address: "0x2222222222222222222222222222222222222222",
    block: "1",
    checkedAt: 1_790_000_000_000,
    token: { name: "Example", symbol: "EXM", decimals: 18, totalSupply: "1000" },
    priceUsd: 500,
    trade: {
      outcome: "ok",
      venue: { dex: "PancakeSwap v2", protocol: "uniswap-v2", pool: A, router: A, via: null },
      amountIn: "1",
      nativeSymbol: "BNB",
      buyTax: 0,
      sellTax: 0,
      transferTax: 0,
      reason: null,
    },
    owner: { owner: A, renounced: false, ownerIsContract: false, roleBased: false },
    powers: [],
    proxy: { kind: null, implementation: null, admin: null },
    pools: [],
    source: { status: "verified", provider: "Sourcify" },
    external: null,
    externalStatus: "unavailable",
    ...over,
  };
}
const external = (over: Partial<ExternalFacts> = {}): ExternalFacts => ({
  provider: "GoPlus",
  fetchedAt: 1,
  honeypot: false,
  buyTax: 0,
  sellTax: 0,
  mintable: false,
  proxy: false,
  blacklist: false,
  openSource: true,
  ownerRenounced: false,
  creator: null,
  holders: null,
  ...over,
});
const rows = (f: TokenSecurityFacts) => transferRestrictions(evaluate(f));
const row = (list: Restriction[], kind: Restriction["kind"]) => list.find((r) => r.kind === kind)!;

describe("transfer restrictions", () => {
  it("lists every kind; nothing found is 'not-found', never a pass", () => {
    const list = rows(facts());
    expect(list.map((r) => r.kind)).toEqual([
      "sell",
      "blacklist",
      "whitelist",
      "limits",
      "cooldown",
      "tradingSwitch",
      "pause",
    ]);
    expect(list.every((r) => r.state === "not-found")).toBe(true);
    expect(row(list, "sell").evidence).toEqual([{ source: "trade", class: "simulated", found: false, step: null }]);
  });

  it("a refused sale or transfer in the trade test is observed", () => {
    const sell = rows(facts({ trade: { ...facts().trade, outcome: "sell-failed", sellTax: null } }));
    expect(row(sell, "sell")).toMatchObject({ state: "observed", evidence: [{ found: true, step: "sell" }] });
    const transfer = rows(facts({ trade: { ...facts().trade, outcome: "transfer-failed" } }));
    expect(row(transfer, "sell").evidence[0]).toMatchObject({ step: "transfer" });
  });

  it("without a trade test or outside answer the sell row is not checked", () => {
    const list = rows(facts({ trade: { ...facts().trade, outcome: "no-pool", venue: null } }));
    expect(row(list, "sell")).toEqual({ kind: "sell", state: "not-checked", evidence: [] });
  });

  it("splits the trading switch from pausing, with the owner check's usability", () => {
    const list = rows(
      facts({
        powers: [{ power: "pause", functions: ["pause()", "enableTrading()"] }],
        owner: { owner: A, renounced: true, ownerIsContract: false, roleBased: false },
      }),
    );
    expect(row(list, "tradingSwitch")).toMatchObject({
      state: "possible",
      evidence: [{ source: "code", class: "heuristic", functions: ["enableTrading()"], usable: "no" }],
    });
    expect(row(list, "pause").evidence[0]).toMatchObject({ functions: ["pause()"] });
  });

  it("functions read from verified source are labelled verified, with who may call them", () => {
    const list = rows(
      facts({
        powers: [
          {
            power: "blacklist",
            functions: ["setBots(address[])"],
            basis: "source",
            details: [{ signature: "setBots(address[])", access: "owner", limits: [] }],
          },
        ],
      }),
    );
    expect(row(list, "blacklist").evidence[0]).toMatchObject({
      source: "source",
      class: "verified",
      access: "owner",
      usable: "yes",
    });
  });

  it("adds GoPlus's fields: every yes, or a single no", () => {
    const ext = external({
      blacklist: true,
      restrictions: {
        whitelist: false,
        transferPausable: true,
        tradingCooldown: null,
        antiWhale: true,
        antiWhaleModifiable: true,
        cannotSellAll: false,
        cannotBuy: false,
      },
    });
    const list = rows(facts({ external: ext, externalStatus: "ok" }));
    expect(row(list, "blacklist")).toMatchObject({
      state: "possible",
      evidence: [{ field: "blacklist", found: true }],
    });
    expect(row(list, "limits").evidence.map((e) => e.source === "external" && e.field)).toEqual([
      "antiWhale",
      "antiWhaleModifiable",
    ]);
    expect(row(list, "pause").state).toBe("possible");
    expect(row(list, "sell").evidence).toHaveLength(2); // the trade test + one "no"
    expect(row(list, "cooldown").evidence).toEqual([]); // unanswered field: nothing shown
    // Answers saved before F-053 have no restriction fields.
    expect(() => rows(facts({ external: external() }))).not.toThrow();
  });

  it("parses GoPlus's restriction fields from a real answer and never trusts types", () => {
    const ext = parseGoPlus(Object.values(goplus.result)[0] as Record<string, unknown>, 1);
    expect(ext.restrictions).toMatchObject({ whitelist: false, transferPausable: false, antiWhale: false });
    expect(parseGoPlus({ is_whitelisted: "yes", transfer_pausable: 1 }, 1).restrictions).toMatchObject({
      whitelist: null,
      transferPausable: true,
    });
  });
});

describe("whitelist functions", () => {
  it("are found in compiled code and in verified source", () => {
    const selector = toFunctionSelector("function setWhitelistEnabled(bool)").slice(2);
    expect(powersIn([`0x63${selector}00`])).toEqual([{ power: "whitelist", functions: ["setWhitelistEnabled(bool)"] }]);
    const powers = powersFromSource(
      [
        { type: "function", name: "addToWhitelist", stateMutability: "nonpayable", inputs: [{ type: "address" }] },
        { type: "function", name: "isWhitelisted", stateMutability: "view", inputs: [{ type: "address" }] },
      ],
      { "T.sol": "contract T { function addToWhitelist(address a) external onlyOwner { ok[a] = true; } }" },
    );
    expect(powers).toEqual([expect.objectContaining({ power: "whitelist", functions: ["addToWhitelist(address)"] })]);
  });
});

describe("restriction texts", () => {
  const t = createTranslator({
    locale: "en",
    messages,
    onError: (error) => {
      throw error;
    },
  }) as unknown as Parameters<typeof evidenceText>[0];

  it("formats every kind of evidence without missing values", () => {
    expect(evidenceText(t, { source: "trade", class: "simulated", found: true, step: "sell" })).toBe(
      "The trade test's sale was refused.",
    );
    expect(
      evidenceText(t, {
        source: "source",
        class: "verified",
        found: true,
        functions: ["setBots(address[])"],
        access: "owner",
        usable: "no",
      }),
    ).toMatch(/^In the published source: setBots\(address\[\]\)\. .+Can't be used/);
    expect(
      evidenceText(t, { source: "external", class: "external", provider: "GoPlus", field: "antiWhale", found: true }),
    ).toBe("GoPlus reports: has max transaction or max wallet limits.");
    expect(
      evidenceText(t, { source: "external", class: "external", provider: "GoPlus", field: "honeypot", found: false }),
    ).toMatch(/^GoPlus doesn't report it/);
  });
});
