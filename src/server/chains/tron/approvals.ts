import "server-only";
import { erc20Abi } from "viem";
import { z } from "zod";
import type { TronChainConfig } from "@/config/tron";
import { isTronAddress, tronFromHex, tronToEvmHex } from "@/lib/chains/tron-address";
import { type TokenDetails, tokenDetails } from "@/server/tokens/registry";
import { tronTokenReader } from "./account";
import { getTronClient, tronGridIndex } from "./providers";

/**
 * Tron spending permissions, read-only (step 1 part E).
 *
 * Tron's free nodes can't search approval events over a wallet's whole history, so the permissions are found from the
 * wallet's own transactions: every approve / increaseAllowance / decreaseAllowance call it sent (TronGrid's free index,
 * newest first, PAGE_SIZE a page), and then each token–spender pair is checked with a live allowance() read. The list
 * shows only permissions that are still open, with their live amount; the page states how many transactions were
 * searched and whether that reached the wallet's first transaction.
 *
 * Cost: 1 TronGrid read per page (free plan: FREE_PAGES, Pro: PRO_PAGES), then one allowance() read per pair (at most
 * MAX_PAIRS, sent as one JSON-RPC batch) and token names through the registry. Level: Free, limited.
 */
export const PAGE_SIZE = 200;
export const FREE_PAGES = 1;
export const PRO_PAGES = 5;
export const MAX_PAIRS = 100;
/** At or above 2^255 a permission is treated as unlimited (wallets ask for 2^256 − 1). */
export const UNLIMITED = 2n ** 255n;

/** approve, increaseAllowance, decreaseAllowance: the spender is the first argument. */
const SELECTORS = new Set(["095ea7b3", "39509351", "a457c2d7"]);

const hexAddress = z.string().regex(/^41[0-9a-fA-F]{40}$/);
const pageAnswer = z.object({
  success: z.boolean().optional(),
  data: z
    .array(
      z
        .object({
          txID: z.string().regex(/^[0-9a-f]{64}$/),
          block_timestamp: z.number().int().nonnegative().optional(),
          raw_data: z
            .object({
              contract: z
                .array(
                  z
                    .object({
                      type: z.string().max(64).optional(),
                      parameter: z
                        .object({
                          value: z
                            .object({
                              owner_address: z.string().optional(),
                              contract_address: hexAddress.optional(),
                              data: z.string().max(100_000).optional(),
                            })
                            .loose(),
                        })
                        .loose(),
                    })
                    .loose(),
                )
                .max(16),
            })
            .loose()
            .optional(),
        })
        .loose(),
    )
    .max(PAGE_SIZE),
  meta: z
    .object({ fingerprint: z.string().max(2_000).optional() })
    .loose()
    .optional(),
});

export interface TronApproval {
  /** The token contract (base58). */
  token: string;
  spender: string;
  /** Live allowance (raw BigInt string, above zero). */
  raw: string;
  unlimited: boolean;
  /** The newest transaction that set or changed it (as found). */
  lastTx: string;
  lastTime: number | null;
}

export interface TronApprovals {
  approvals: TronApproval[];
  tokens: Record<string, TokenDetails | null>;
  /** Transactions sent by the wallet that were searched. */
  searched: number;
  /** The search reached the wallet's first transaction: every approval it ever sent was seen. */
  complete: boolean;
  /** More than MAX_PAIRS token–spender pairs: only the newest were checked. */
  pairsCut: boolean;
  /** Permissions found in the transactions but no longer open (used up, lowered to zero or removed). */
  closed: number;
  /** Pairs whose allowance couldn't be read (node busy, or not a TRC-20 token): not shown, counted. */
  unread: number;
}

interface Pair {
  token: string;
  spender: string;
  lastTx: string;
  lastTime: number | null;
}

/** The token–spender pairs from one page of the wallet's transactions (newest first). Exported for tests. */
export function pairsFromPage(owner: string, page: z.infer<typeof pageAnswer>["data"]): Pair[] {
  const ownerHex = tronToEvmHex(owner).slice(2).toLowerCase();
  const out: Pair[] = [];
  for (const tx of page) {
    for (const contract of tx.raw_data?.contract ?? []) {
      if (contract.type !== "TriggerSmartContract") continue;
      const value = contract.parameter.value;
      // Only what this wallet signed itself.
      if (typeof value.owner_address !== "string" || value.owner_address.toLowerCase() !== `41${ownerHex}`) continue;
      const data = value.data?.toLowerCase() ?? "";
      if (!value.contract_address || data.length < 8 + 128 || !SELECTORS.has(data.slice(0, 8))) continue;
      // Tron's ABI may keep the 0x41 byte inside the 32-byte word: the address is the last 20 bytes.
      const word = data.slice(8, 72);
      if (!/^0{22}(?:00|41)[0-9a-f]{40}$/.test(word)) continue;
      out.push({
        token: tronFromHex(value.contract_address),
        spender: tronFromHex(`41${word.slice(24)}`),
        lastTx: tx.txID,
        lastTime: tx.block_timestamp ?? null,
      });
    }
  }
  return out;
}

export async function getTronApprovals(chain: TronChainConfig, owner: string, pages: number): Promise<TronApprovals> {
  if (!isTronAddress(owner)) throw new Error("not a Tron address");
  const seen = new Map<string, Pair>();
  let searched = 0;
  let complete = false;
  let fingerprint: string | undefined;
  for (let i = 0; i < pages; i++) {
    let answer: unknown;
    try {
      answer = await tronGridIndex(chain, `/v1/accounts/${owner}/transactions`, {
        only_from: true,
        limit: PAGE_SIZE,
        ...(fingerprint ? { fingerprint } : {}),
      });
    } catch (error) {
      // The first page is the minimum: without it there's nothing to show. Later pages only shorten the search.
      if (i === 0) throw error;
      break;
    }
    const page = pageAnswer.parse(answer);
    if (page.success === false) {
      if (i === 0) throw new Error("TronGrid refused");
      break;
    }
    searched += page.data.length;
    // Newest first: the first time a pair is seen is its latest change.
    for (const pair of pairsFromPage(owner, page.data)) {
      const key = `${pair.token}:${pair.spender}`;
      if (!seen.has(key)) seen.set(key, pair);
    }
    fingerprint = page.meta?.fingerprint;
    if (page.data.length < PAGE_SIZE || !fingerprint) {
      complete = true;
      break;
    }
  }

  const pairs = [...seen.values()];
  const checked = pairs.slice(0, MAX_PAIRS);
  const client = getTronClient(chain);
  const ownerHex = tronToEvmHex(owner);
  const allowances = await Promise.all(
    checked.map((pair) =>
      client
        .readContract({
          address: tronToEvmHex(pair.token),
          abi: erc20Abi,
          functionName: "allowance",
          args: [ownerHex, tronToEvmHex(pair.spender)],
        })
        .catch(() => null),
    ),
  );

  const approvals: TronApproval[] = [];
  let closed = 0;
  let unread = 0;
  checked.forEach((pair, i) => {
    const value = allowances[i];
    if (typeof value !== "bigint") {
      unread += 1;
      return;
    }
    if (value === 0n) {
      closed += 1;
      return;
    }
    approvals.push({ ...pair, raw: value.toString(), unlimited: value >= UNLIMITED });
  });
  // Unlimited permissions first, then the newest.
  approvals.sort((a, b) => Number(b.unlimited) - Number(a.unlimited) || (b.lastTime ?? 0) - (a.lastTime ?? 0));

  const tokenList = [...new Set(approvals.map((a) => a.token))];
  const hexOf = new Map(tokenList.map((token) => [token, tronToEvmHex(token).toLowerCase()]));
  const details =
    tokenList.length === 0
      ? new Map<string, TokenDetails | null>()
      : await tokenDetails("tron", [...hexOf.values()], tronTokenReader(chain)).catch(
          () => new Map<string, TokenDetails | null>(),
        );

  return {
    approvals,
    tokens: Object.fromEntries(tokenList.map((token) => [token, details.get(hexOf.get(token)!) ?? null])),
    searched,
    complete,
    pairsCut: pairs.length > MAX_PAIRS,
    closed,
    unread,
  };
}
