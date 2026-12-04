/**
 * Suspicious transfer warnings for one transaction (F-051). Pure and browser-safe; uses only what the transaction page
 * already read. Every finding is a heuristic: the page labels it so and never says a transaction is safe.
 *
 *  - zero-value: every token transfer in the transaction moved 0 tokens. When tokens "left" a wallet that didn't
 *    send the transaction, someone else made them appear in that wallet's history (`transferFrom` of 0 needs no
 *    permission on many tokens): the classic address-poisoning step.
 *  - dust-batch: tiny amounts (or zero, or fake tokens) sent to several different addresses at once.
 *  - fake-token: a token copying a well-known symbol from a contract that isn't the real one on this network.
 *  - lookalike: two different addresses in the transaction start and end the same way.
 */
import { DUST_USD, imitatedSymbol, looksAlike } from "@/lib/activity/suspicious";
import type { TxDetails } from "@/lib/chains/types";

export type TxFinding =
  | { kind: "zero-value"; count: number; thirdParty: boolean }
  | { kind: "dust-batch"; recipients: number }
  | { kind: "fake-token"; token: string; symbol: string; copies: string }
  | { kind: "lookalike"; a: string; b: string };

const ZERO = "0x0000000000000000000000000000000000000000";
/** Different recipients of tiny amounts in one transaction before it reads as a dust batch. */
export const DUST_BATCH_MIN = 3;

type TxInput = Pick<TxDetails, "chain" | "from" | "to" | "value" | "transfers" | "tokens" | "prices">;

export function suspiciousTx(tx: TxInput): TxFinding[] {
  const findings: TxFinding[] = [];
  const sender = tx.from.toLowerCase();
  const tokens = tx.transfers.filter((t) => t.standard === "erc20");
  const isZero = (amount: string) => /^0*$/.test(amount);

  const fakes = new Map<string, { symbol: string; copies: string }>();
  for (const t of tokens) {
    const token = t.token.toLowerCase();
    if (fakes.has(token)) continue;
    const info = tx.tokens[token];
    const copies = info ? imitatedSymbol(tx.chain, token, info.symbol) : null;
    if (copies && info) fakes.set(token, { symbol: info.symbol, copies });
  }
  for (const [token, f] of fakes) findings.push({ kind: "fake-token", token, ...f });

  // Zero-value: only when nothing else really moved (a real swap or claim can include a 0 part).
  const nothingElse = tx.transfers.every((t) => t.standard === "erc20" && isZero(t.amount)) && isZero(tx.value || "0");
  if (tokens.length > 0 && nothingElse) {
    const thirdParty = tokens.some((t) => t.from.toLowerCase() !== sender && t.from.toLowerCase() !== ZERO);
    findings.push({ kind: "zero-value", count: tokens.length, thirdParty });
  }

  // Dust batch: every transfer tiny, zero or fake, to several different addresses.
  const usd = (token: string, raw: string): number | null => {
    const info = tx.tokens[token.toLowerCase()];
    const price = tx.prices[token.toLowerCase()];
    if (!info || info.decimals === null || price === undefined) return null;
    return (Number(raw) / 10 ** info.decimals) * price;
  };
  const trivial = (t: (typeof tx.transfers)[number]) => {
    if (t.standard !== "erc20") return false;
    if (isZero(t.amount) || fakes.has(t.token.toLowerCase())) return true;
    const value = usd(t.token, t.amount);
    return value !== null && value < DUST_USD;
  };
  const recipients = new Set(tx.transfers.map((t) => t.to.toLowerCase()));
  if (!nothingElse && tx.transfers.length > 0 && tx.transfers.every(trivial) && recipients.size >= DUST_BATCH_MIN)
    findings.push({ kind: "dust-batch", recipients: recipients.size });

  // Look-alike pairs among the addresses involved.
  const addresses = [
    ...new Set(
      [tx.from, tx.to ?? "", ...tx.transfers.flatMap((t) => [t.from, t.to])]
        .map((a) => a.toLowerCase())
        .filter(Boolean),
    ),
  ];
  const seen = new Set<string>();
  for (let i = 0; i < addresses.length; i++)
    for (let j = i + 1; j < addresses.length; j++) {
      const a = addresses[i]!;
      const b = addresses[j]!;
      if (!looksAlike(a, b) || seen.has(a) || seen.has(b)) continue;
      seen.add(a).add(b);
      findings.push({ kind: "lookalike", a, b });
    }
  return findings;
}

/** Every address in the transaction, for the browser's address-book look-alike check. */
export function txAddresses(tx: Pick<TxDetails, "from" | "to" | "transfers">): string[] {
  return [
    ...new Set(
      [tx.from, tx.to ?? "", ...tx.transfers.flatMap((t) => [t.from, t.to])]
        .filter(Boolean)
        .map((a) => a.toLowerCase()),
    ),
  ];
}
