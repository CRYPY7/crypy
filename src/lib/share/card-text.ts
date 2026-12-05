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
