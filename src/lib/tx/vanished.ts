/**
 * F-031: a transaction this site saw pending that the network no longer knows. Its sender and nonce were remembered
 * while it was pending, so the reason can be told from evidence instead of guessed:
 *  - replaced: the sender's nonce has moved past it, so another transaction with the same nonce was confirmed (a
 *    "speed up" or "cancel" in the wallet, or any other transaction sent with that nonce). This one can never confirm.
 *  - dropped: the nonce is still unused, so it simply left the nodes' waiting pool (too low a fee, or the node
 *    restarted). It isn't on the chain; the wallet may send it again, or send something else with that nonce.
 */
export interface PendingSeen {
  /** Lower case. */
  from: string;
  nonce: number;
  /** When it was last seen pending (ms). */
  seenAt: number;
}

export interface VanishedTx extends PendingSeen {
  verdict: "replaced" | "dropped";
  /** The sender's next nonce now (transactions confirmed from that address). */
  senderNonce: number;
}

/** null when the remembered facts are malformed. */
export function vanishedVerdict(seen: PendingSeen, senderNonce: number): VanishedTx | null {
  if (!Number.isSafeInteger(seen.nonce) || seen.nonce < 0 || !Number.isSafeInteger(senderNonce) || senderNonce < 0)
    return null;
  if (!/^0x[0-9a-f]{40}$/.test(seen.from)) return null;
  return { ...seen, senderNonce, verdict: senderNonce > seen.nonce ? "replaced" : "dropped" };
}

export function parsePendingSeen(raw: unknown): PendingSeen | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.from !== "string" || typeof r.nonce !== "number" || typeof r.seenAt !== "number") return null;
  const from = r.from.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(from) || !Number.isSafeInteger(r.nonce) || r.nonce < 0) return null;
  return { from, nonce: r.nonce, seenAt: r.seenAt };
}
