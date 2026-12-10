/**
 * Wallet Statement: the calculation and the balance check. Pure and browser-safe, so the server and the browser mode
 * give the same answer from the same data. Every amount is a raw bigint (smallest unit); nothing is ever rounded.
 *
 * Opening balance + in − out − fees = expected closing balance. Opening and closing are read from the blockchain, never
 * assumed; whatever the movements don't explain is reported as `unexplained`.
 *
 * Network fees are paid in the network's coin: they are part of a coin statement's balance, and only information in a
 * token statement.
 */
export interface StatementMovement {
  /** Unique per movement (the transfer index's own id). */
  id: string;
  hash: string;
  block: number;
  /** Unix seconds; null when the block's time couldn't be read. */
  time: number | null;
  /** Order inside the block where known (a token event's log index). */
  order: number | null;
  direction: "in" | "out" | "self";
  from: string;
  to: string | null;
  raw: bigint;
  /** Moved by a contract, not by the transaction itself. */
  internal: boolean;
  /** The wallet wrapped or unwrapped the network's coin: the token contract makes no transfer event for these. */
  wrap?: "wrap" | "unwrap";
}

/** A transaction the wallet itself sent, so it paid the network fee. */
export interface StatementSentTx {
  hash: string;
  block: number;
  time: number | null;
  txIndex: number | null;
  /** Null when it couldn't be read. */
  fee: bigint | null;
  failed: boolean;
  to: string | null;
}

export interface StatementInput {
  /** The network's own coin, whose balance also pays the fees. */
  native: boolean;
  movements: readonly StatementMovement[];
  sent: readonly StatementSentTx[];
  opening: bigint | null;
  closing: bigint | null;
  /** False when the list of movements is known to have gaps (size limit, unreadable rows). */
  movementsComplete: boolean;
  /** Transactions the blockchain counted for this wallet that couldn't be found. */
  missingTxs: number;
}

export type StatementRowKind = "received" | "sent" | "self" | "wrap" | "unwrap" | "fee" | "failed";

export interface StatementRow {
  id: string;
  hash: string;
  block: number;
  time: number | null;
  kind: StatementRowKind;
  /** The other side; null for a contract creation or an unknown receiver. */
  counterparty: string | null;
  in: bigint;
  out: bigint;
  /** The network fee, on one row of each transaction the wallet sent; in the network's coin. */
  fee: bigint | null;
  internal: boolean;
  /** Balance after this row; null without an opening balance. */
  balance: bigint | null;
}

/**
 * - matches: everything adds up to the closing balance read from the blockchain.
 * - difference: everything was read, but `unexplained` isn't covered by transfers (e.g. a token that grows by itself).
 * - incomplete: part of the period, a fee or a transaction couldn't be read.
 * - unavailable: the opening or closing balance couldn't be read.
 */
export type StatementStatus = "matches" | "difference" | "incomplete" | "unavailable";

export interface StatementResult {
  status: StatementStatus;
  rows: StatementRow[];
  opening: bigint | null;
  closing: bigint | null;
  totalIn: bigint;
  totalOut: bigint;
  /** Fees of the transactions read; part of the balance only in a coin statement. */
  fees: bigint;
  /** Transactions whose fee couldn't be read. */
  feesUnread: number;
  /** Closing balance minus what the rows add up to; null when a balance is missing. */
  unexplained: bigint | null;
}

const FEE_ORDER = -1;

export function buildStatement(input: StatementInput): StatementResult {
  const sentBy = new Map(input.sent.map((t) => [t.hash, t]));
  // A failed transaction moves nothing, whatever an index says about it.
  const movements = input.movements.filter((m) => !sentBy.get(m.hash)?.failed);
  const feeShown = new Set<string>();

  // Oldest first. Inside a block: transactions the wallet didn't send (position unknown) first, then its own in their
  // order, so a wallet that received and then spent in one block doesn't seem to go below zero.
  const position = (hash: string) => sentBy.get(hash)?.txIndex ?? -1;
  const sorted = [...movements].sort(
    (a, b) =>
      a.block - b.block ||
      (a.order !== null && b.order !== null
        ? a.order - b.order
        : position(a.hash) - position(b.hash) ||
          (a.hash === b.hash ? Number(a.internal) - Number(b.internal) : a.hash < b.hash ? -1 : 1)),
  );

  const rows: Omit<StatementRow, "balance">[] = sorted.map((m) => {
    const own = sentBy.get(m.hash);
    const first = own !== undefined && !feeShown.has(m.hash);
    if (first) feeShown.add(m.hash);
    return {
      id: m.id,
      hash: m.hash,
      block: m.block,
      time: m.time,
      // The wallet's own transaction that carried no coin (a token transfer, an approval) only cost its fee.
      kind:
        input.native && first && m.raw === 0n
          ? "fee"
          : (m.wrap ?? (m.direction === "self" ? "self" : m.direction === "in" ? "received" : "sent")),
      counterparty: m.direction === "in" ? m.from : m.to,
      in: m.direction === "in" ? m.raw : 0n,
      out: m.direction === "out" ? m.raw : 0n,
      fee: first ? own.fee : null,
      internal: m.internal,
    };
  });

  // Coin statements also list the transactions that only cost a fee (token approvals, swaps paid in tokens, failures).
  if (input.native) {
    for (const t of input.sent) {
      if (feeShown.has(t.hash)) continue;
      rows.push({
        id: `${t.hash}:fee`,
        hash: t.hash,
        block: t.block,
        time: t.time,
        kind: t.failed ? "failed" : "fee",
        counterparty: t.to,
        in: 0n,
        out: 0n,
        fee: t.fee,
        internal: false,
      });
    }
    const rank = new Map(rows.map((r, i) => [r.id, r.id.endsWith(":fee") ? FEE_ORDER : i]));
    rows.sort((a, b) => a.block - b.block || position(a.hash) - position(b.hash) || rank.get(a.id)! - rank.get(b.id)!);
  }

  let totalIn = 0n;
  let totalOut = 0n;
  let fees = 0n;
  let balance = input.opening;
  const withBalance = rows.map((r): StatementRow => {
    totalIn += r.in;
    totalOut += r.out;
    fees += r.fee ?? 0n;
    if (balance !== null) balance += r.in - r.out - (input.native ? (r.fee ?? 0n) : 0n);
    return { ...r, balance };
  });

  const feesUnread = input.sent.filter((t) => t.fee === null).length;
  const unexplained = balance === null || input.closing === null ? null : input.closing - balance;
  const complete = input.movementsComplete && (!input.native || (feesUnread === 0 && input.missingTxs === 0));
  return {
    status:
      unexplained === null ? "unavailable" : !complete ? "incomplete" : unexplained === 0n ? "matches" : "difference",
    rows: withBalance,
    opening: input.opening,
    closing: input.closing,
    totalIn,
    totalOut,
    fees,
    feesUnread,
    unexplained,
  };
}
