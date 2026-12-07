/**
 * Shareable safety cards (F-237): what the image says, built from real results. Pure, so tests can check that the
 * text never contains a "safe" verdict and always carries the check's date.
 */
export interface TokenCardData {
  symbol: string;
  chainName: string;
  address: string;
  level: "serious" | "risks" | "warnings" | "none-found";
  counts: { critical: number; high: number; medium: number; low: number; unchecked: number };
  /** ISO time of the check. */
  checkedAt: string;
}

export interface AddressCardData {
  address: string;
  chains: number;
  approvals: number;
  attention: number;
  malicious: number;
  unlimited: number;
  checkedAt: string;
}

export interface CardText {
  eyebrow: string;
  title: string;
  headline: string;
  tone: "danger" | "warning" | "neutral";
  facts: { label: string; value: string }[];
  footer: string;
}

const LEVEL: Record<TokenCardData["level"], { text: string; tone: CardText["tone"] }> = {
  serious: { text: "Serious risks found", tone: "danger" },
  risks: { text: "Risks found", tone: "danger" },
  warnings: { text: "Some warnings", tone: "warning" },
  "none-found": { text: "No major risks found in these checks", tone: "neutral" },
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const NOT_A_VERDICT = "Not a guarantee: CRYPY never calls a token or wallet safe.";

export function tokenCardText(d: TokenCardData): CardText {
  const level = LEVEL[d.level];
  return {
    eyebrow: `Token check · ${d.chainName}`,
    title: `${d.symbol} ${short(d.address)}`,
    headline: level.text,
    tone: level.tone,
    facts: [
      { label: "Critical", value: String(d.counts.critical) },
      { label: "High", value: String(d.counts.high) },
      { label: "Medium", value: String(d.counts.medium) },
      { label: "Not checked", value: String(d.counts.unchecked) },
    ],
    footer: `Checked ${day(d.checkedAt)}. ${NOT_A_VERDICT}`,
  };
}

export function addressCardText(d: AddressCardData): CardText {
  const tone: CardText["tone"] = d.malicious > 0 ? "danger" : d.attention > 0 ? "warning" : "neutral";
  return {
    eyebrow: "Wallet approvals check",
    title: short(d.address),
    headline:
      d.malicious > 0
        ? `${d.malicious} approval${d.malicious === 1 ? "" : "s"} to known scam contracts`
        : d.attention > 0
          ? `${d.attention} approval${d.attention === 1 ? "" : "s"} need attention`
          : "No approvals needing attention found",
    tone,
    facts: [
      { label: "Approvals", value: String(d.approvals) },
      { label: "Need attention", value: String(d.attention) },
      { label: "Unlimited", value: String(d.unlimited) },
      { label: "Chains checked", value: String(d.chains) },
    ],
    footer: `Checked ${day(d.checkedAt)}. ${NOT_A_VERDICT}`,
  };
}

const TESTNET = "Test network: its coins and tokens have no value.";
/** Big numbers in a card box: "1.5B", "21M", "950K" (English, like the rest of the card). */
export const compact = (value: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(value);

export interface CreatedTokenCardData {
  symbol: string;
  chainName: string;
  testnet: boolean;
  address: string;
  kind: "standard" | "tax";
  /** Whole tokens (already scaled by decimals); null when the token didn't answer. */
  supply: number | null;
  /** null: ownership renounced. */
  owner: string | null;
  /** Tax tokens: whether trading was opened; null for standard tokens or unknown. */
  tradingOpen: boolean | null;
  /** Source match on Sourcify, the only "verified" CRYPY claims. */
  sourcify: "verified" | "pending" | "failed";
  /** ISO time of the reading. */
  checkedAt: string;
}

/** A token made with CRYPY's Token Creator: plain facts read from the chain, never a verdict on the project. */
export function createdTokenCardText(d: CreatedTokenCardData): CardText {
  const headline =
    d.kind === "tax"
      ? d.tradingOpen === true
        ? "Tax token · trading open"
        : d.tradingOpen === false
          ? "Tax token · trading not open yet"
          : "Tax token"
      : "Standard token (no tax)";
  return {
    eyebrow: `Made with CRYPY Token Creator · ${d.chainName}`,
    title: `${d.symbol} ${short(d.address)}`,
    headline,
    tone: "neutral",
    facts: [
      { label: "Supply", value: d.supply === null ? "?" : compact(d.supply) },
      { label: "Owner", value: d.owner ? short(d.owner) : "Renounced" },
      { label: "Source code", value: d.sourcify === "verified" ? "Sourcify match" : "Not matched yet" },
    ],
    footer: `${d.testnet ? `${TESTNET} ` : ""}Read from the chain ${day(d.checkedAt)}. ${NOT_A_VERDICT}`,
  };
}

export interface LockCardData {
  id: string;
  /** "CAKE" or, for a pool token, "CAKE/WBNB LP". */
  title: string;
  chainName: string;
  testnet: boolean;
  status: "locked" | "unlocking" | "unlocked" | "closed";
  /** Still in the lock, in whole tokens. */
  remaining: number;
  /** Share of the token's supply still locked, already formatted ("52.5%"), or "" when unknown. */
  share: string;
  /** Seconds: the unlock (or full unlock for a gradual lock). */
  endTime: number;
  gradual: boolean;
  checkedAt: string;
}

const date = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

/** A lock in CRYPY's lock contract, as the contract reports it: what is still locked and until when. */
export function lockCardText(d: LockCardData): CardText {
  const [headline, tone]: [string, CardText["tone"]] =
    d.status === "locked"
      ? [d.gradual ? `Locked · unlocks gradually by ${date(d.endTime)}` : `Locked until ${date(d.endTime)}`, "neutral"]
      : d.status === "unlocking"
        ? [`Unlocking now, fully by ${date(d.endTime)}`, "warning"]
        : d.status === "unlocked"
          ? ["Unlocked: the owner can withdraw", "warning"]
          : ["Lock ended: everything withdrawn", "warning"];
  return {
    eyebrow: `Token lock #${d.id} · ${d.chainName}`,
    title: d.title,
    headline,
    tone,
    facts: [
      { label: "Still locked", value: compact(d.remaining) },
      { label: "Of supply", value: d.share || "?" },
      { label: d.gradual ? "Fully unlocked" : "Unlock date", value: date(d.endTime) },
    ],
    footer: `${d.testnet ? `${TESTNET} ` : ""}Read from the lock contract ${day(d.checkedAt)}. ${NOT_A_VERDICT}`,
  };
}
