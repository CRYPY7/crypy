/**
 * Transfer restrictions (F-053): every way a token could stop a holder from selling or sending it, from the facts the
 * token check already has: the trade test, functions found in verified source or compiled code, and the outside
 * provider's fields. Pure and chain-family neutral. Each piece of evidence keeps its class; a kind with nothing found is
 * "not-found" (never "safe"), and one nobody could check is "not-checked".
 */
import type { CheckClass, ExternalRestrictions, FunctionAccess, PowerFact, SecurityReport } from "./types";
import { weakestAccess } from "./evaluate";

export type RestrictionKind = "sell" | "blacklist" | "whitelist" | "limits" | "cooldown" | "tradingSwitch" | "pause";

/** Outside-provider fields shown per kind (keys of the text `restrictions.external.<field>`). */
export type ExternalField =
  | "honeypot"
  | "cannotSellAll"
  | "cannotBuy"
  | "blacklist"
  | keyof Pick<ExternalRestrictions, "whitelist" | "antiWhale" | "antiWhaleModifiable" | "tradingCooldown">
  | "transferPausable";

export type RestrictionEvidence =
  | { source: "trade"; class: "simulated"; found: boolean; step: "sell" | "transfer" | null }
  | {
      source: "source" | "code";
      class: CheckClass;
      found: true;
      functions: string[];
      access: FunctionAccess | null;
      /** The owner check's view: can anyone still use it ("no" = ownership renounced, no roles). */
      usable: "yes" | "no" | "contract" | null;
    }
  | { source: "external"; class: "external"; provider: string; field: ExternalField; found: boolean };

export type RestrictionState = "observed" | "possible" | "not-found" | "not-checked";

export interface Restriction {
  kind: RestrictionKind;
  state: RestrictionState;
  evidence: RestrictionEvidence[];
}

export const RESTRICTION_KINDS: readonly RestrictionKind[] = [
  "sell",
  "blacklist",
  "whitelist",
  "limits",
  "cooldown",
  "tradingSwitch",
  "pause",
];

/** Functions that open or close trading (the rest of the "pause" power pauses transfers). */
const TRADING_SWITCH = /trading|launch/i;

type Facts = SecurityReport["facts"];

function codeEvidence(
  report: Pick<SecurityReport, "facts" | "checks">,
  power: PowerFact["power"],
  filter?: (signature: string) => boolean,
): RestrictionEvidence | null {
  const fact = report.facts.powers.find((p) => p.power === power);
  if (!fact) return null;
  const functions = fact.functions.filter((f) => !filter || filter(f));
  if (functions.length === 0) return null;
  const details = fact.details?.filter((d) => functions.includes(d.signature));
  const fromSource = fact.basis === "source";
  const usable = report.checks.find((c) => c.id === `power.${power}`)?.values?.usable;
  return {
    source: fromSource ? "source" : "code",
    // A function in published, matching source is confirmed; one found by its selector in compiled code is a guess.
    class: fromSource ? "verified" : "heuristic",
    found: true,
    functions: functions.slice(0, 4),
    access: fromSource ? weakestAccess({ ...fact, details }) : null,
    usable: usable === "yes" || usable === "no" || usable === "contract" ? usable : null,
  };
}

function externalEvidence(facts: Facts, pairs: [ExternalField, boolean | null | undefined][]): RestrictionEvidence[] {
  const ext = facts.external;
  if (!ext) return [];
  const out: RestrictionEvidence[] = [];
  for (const [field, value] of pairs) {
    if (value === null || value === undefined) continue;
    out.push({ source: "external", class: "external", provider: ext.provider, field, found: value });
  }
  // Only "yes" answers and one "no" per kind: several "no"s say the same thing.
  const yes = out.filter((e) => e.found);
  return yes.length > 0 ? yes : out.slice(0, 1);
}

function tradeEvidence(facts: Facts): RestrictionEvidence | null {
  const o = facts.trade.outcome;
  if (o === "sell-failed" || o === "approve-failed")
    return { source: "trade", class: "simulated", found: true, step: "sell" };
  if (o === "transfer-failed") return { source: "trade", class: "simulated", found: true, step: "transfer" };
  if (o === "ok") return { source: "trade", class: "simulated", found: false, step: null };
  return null;
}

function stateOf(evidence: RestrictionEvidence[], checkedHere: boolean): RestrictionState {
  if (evidence.some((e) => e.source === "trade" && e.found)) return "observed";
  if (evidence.some((e) => e.found)) return "possible";
  return evidence.length > 0 || checkedHere ? "not-found" : "not-checked";
}

export function transferRestrictions(report: Pick<SecurityReport, "facts" | "checks">): Restriction[] {
  const { facts } = report;
  const r = facts.external?.restrictions;
  const list = (...items: (RestrictionEvidence | null)[]) => items.filter((e): e is RestrictionEvidence => e !== null);
  const rows: { kind: RestrictionKind; evidence: RestrictionEvidence[]; codeChecked: boolean }[] = [
    {
      kind: "sell",
      evidence: [
        ...list(tradeEvidence(facts)),
        ...externalEvidence(facts, [
          ["honeypot", facts.external?.honeypot],
          ["cannotSellAll", r?.cannotSellAll],
          ["cannotBuy", r?.cannotBuy],
        ]),
      ],
      // Only the trade test or the provider can tell; the code check doesn't cover it.
      codeChecked: false,
    },
    {
      kind: "blacklist",
      evidence: [
        ...list(codeEvidence(report, "blacklist")),
        ...externalEvidence(facts, [["blacklist", facts.external?.blacklist]]),
      ],
      codeChecked: true,
    },
    {
      kind: "whitelist",
      evidence: [...list(codeEvidence(report, "whitelist")), ...externalEvidence(facts, [["whitelist", r?.whitelist]])],
      codeChecked: true,
    },
    {
      kind: "limits",
      evidence: [
        ...list(codeEvidence(report, "limits")),
        ...externalEvidence(facts, [
          ["antiWhale", r?.antiWhale],
          ["antiWhaleModifiable", r?.antiWhaleModifiable],
        ]),
      ],
      codeChecked: true,
    },
    {
      kind: "cooldown",
      evidence: [
        ...list(codeEvidence(report, "cooldown")),
        ...externalEvidence(facts, [["tradingCooldown", r?.tradingCooldown]]),
      ],
      codeChecked: true,
    },
    {
      kind: "tradingSwitch",
      evidence: list(codeEvidence(report, "pause", (f) => TRADING_SWITCH.test(f))),
      codeChecked: true,
    },
    {
      kind: "pause",
      evidence: [
        ...list(codeEvidence(report, "pause", (f) => !TRADING_SWITCH.test(f))),
        ...externalEvidence(facts, [["transferPausable", r?.transferPausable]]),
      ],
      codeChecked: true,
    },
  ];
  return rows.map(({ kind, evidence, codeChecked }) => ({ kind, state: stateOf(evidence, codeChecked), evidence }));
}
