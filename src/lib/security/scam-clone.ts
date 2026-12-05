import type { CodeFingerprint } from "./code-fingerprint";

/**
 * Scam-clone check (F-193): does a contract's code (fingerprint, see code-fingerprint.ts) match a template that
 * several tokens flagged as honeypots were made from? A heuristic: matching code is strong evidence of the same
 * template, but no match says nothing about safety (most scams aren't on the list).
 */
export interface TemplateCheck {
  provider: "honeypot.is" | "goplus";
  honeypot: boolean;
  /** YYYY-MM-DD. */
  checkedAt: string;
}

export interface TemplateEvidence {
  chain: string;
  token: string;
  symbol: string | null;
  checks: TemplateCheck[];
}

export interface ScamTemplate {
  id: string;
  fingerprint: string;
  size: number;
  /** Tokens with this code that Honeypot.is flagged when the list was built. */
  flaggedTokens: number;
  firstSeen: string;
  evidence: TemplateEvidence[];
}

export interface CloneCheck {
  chain: string;
  address: string;
  checkedAt: number;
  /** match: same code as a listed template; no-match; small: code too small to compare (often a proxy); no-code. */
  status: "match" | "no-match" | "small" | "no-code";
  fingerprint: string | null;
  template: ScamTemplate | null;
  /** How many templates were compared. */
  templates: number;
}

/** The template whose fingerprint equals `fp`. */
export function matchTemplate(fp: CodeFingerprint | null, templates: readonly ScamTemplate[]): ScamTemplate | null {
  if (!fp) return null;
  return templates.find((t) => t.fingerprint === fp.hash) ?? null;
}
