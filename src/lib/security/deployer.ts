/**
 * Who created a contract (F-069). Pure types and helpers; the adapter reads the chain.
 */
export interface DeployerInfo {
  chain: string;
  address: string;
  checkedAt: number;
  /**
   * found: creation block (and usually the wallet) found; no-archive: no node that keeps old state;
   * not-contract: no code at this address now.
   */
  status: "found" | "no-archive" | "not-contract";
  block: number | null;
  /** Unix seconds. */
  time: number | null;
  /** The wallet that sent the creating transaction (lower-case); null when the transaction wasn't found. */
  creator: string | null;
  tx: string | null;
  /** The contract that created it (a factory), when the creating transaction called one. */
  factory: string | null;
  /** Other contracts the same wallet created itself; null when that couldn't be looked up. */
  others: { address: string; block: number; tx: string }[] | null;
  /** More creations may exist beyond the transactions read. */
  othersMore: boolean;
}

export interface Receipt {
  transactionHash: string;
  from: string;
  to: string | null;
  contractAddress: string | null;
  logs: { address: string }[];
}

/**
 * The transaction that created `address` among a block's receipts: the one whose `contractAddress` is it (sent
 * directly), else the first whose logs it emitted (created by another contract, which then emits in its constructor).
 */
export function creationReceipt(
  receipts: Receipt[],
  address: string,
): { tx: string; creator: string; factory: string | null } | null {
  const target = address.toLowerCase();
  const direct = receipts.find((r) => r.contractAddress?.toLowerCase() === target);
  if (direct) return { tx: direct.transactionHash.toLowerCase(), creator: direct.from.toLowerCase(), factory: null };
  const viaFactory = receipts.find((r) => r.logs.some((l) => l.address.toLowerCase() === target));
  if (viaFactory)
    return {
      tx: viaFactory.transactionHash.toLowerCase(),
      creator: viaFactory.from.toLowerCase(),
      factory: viaFactory.to?.toLowerCase() ?? null,
    };
  return null;
}

/** The first block where `hasCode(block)` is true, between 0 and `head` (which must have code). */
export async function firstBlockWith(hasCode: (block: bigint) => Promise<boolean>, head: bigint): Promise<bigint> {
  let lo = 0n;
  let hi = head;
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (await hasCode(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
