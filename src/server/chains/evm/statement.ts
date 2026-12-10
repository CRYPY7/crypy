import "server-only";
import { type PublicClient, erc20Abi, getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { knownContract } from "@/config/known-contracts";
import type { StatementData, StatementLimits } from "@/lib/chains/types";
import type { StatementMovement, StatementSentTx } from "@/lib/statement/compute";
import { type AnkrSentTx, ankrSentTxs, ankrTokenRows } from "./ankr-index";
import { assetTransfersPage } from "./alchemy-transfers";
import {
  BudgetExhaustedError,
  type Provider,
  alchemyProvider,
  freeOldStateClient,
  getEvmClient,
  oldStateClient,
} from "./providers";

/**
 * Wallet Statement, EVM part: everything that changed one wallet's balance of one asset between two blocks.
 *
 * - Movements: Alchemy's transfer index, both directions (120 units a page of 1,000). A coin statement also needs the
 *   coins moved by contracts ("internal"), so it exists only on networks where that index was tested. A page that
 *   fails is asked again; when Alchemy still can't answer, a token's transfers come from Ankr's free index.
 * - Balances: read at the block before the period and at its last block (old-state node).
 * - Fees: the receipt of each transaction the wallet sent (free nodes first, like every ordinary read); for busy
 *   wallets, Ankr's free transaction list instead (1,000 a call).
 * - Failed transactions: Alchemy's index leaves them out, but they cost a fee. The blockchain's own count of the
 *   wallet's transactions shows how many are missing. Ankr's list has them; a search over past counts finds the rest.
 */
const PAGE = 1_000;
const READS_AT_ONCE = 8;
/** Networks whose wrapped coin makes Deposit/Withdrawal events instead of transfers (checked: WETH, WBNB). */
const CLASSIC_WRAPPED = new Set(["ethereum", "bsc"]);
/** Networks where gas used × gas price is the whole fee (no L1 data fee), so a list of transactions is enough. */
const ONE_PART_FEES = new Set(["ethereum", "bsc"]);
/** From this many transactions, the second index's list is used instead of one receipt each. */
const LIST_WORTH_IT = 100;
/** From this many unlisted transactions, that list is asked before searching for them one by one. */
const SEARCH_WORTH_IT = 3;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const hex = (n: bigint | number) => `0x${n.toString(16)}`;

interface IndexRow extends StatementMovement {
  external: boolean;
}

/** One untrusted row of the transfer index; null when a field the calculation needs is malformed. */
export function parseIndexRow(raw: unknown, owner: string): IndexRow | null {
  const t = raw as {
    blockNum?: unknown;
    hash?: unknown;
    uniqueId?: unknown;
    from?: unknown;
    to?: unknown;
    category?: unknown;
    rawContract?: { value?: unknown };
    metadata?: { blockTimestamp?: unknown };
  } | null;
  if (!t || typeof t.hash !== "string" || !HASH.test(t.hash)) return null;
  if (typeof t.blockNum !== "string" || !/^0x[0-9a-fA-F]{1,12}$/.test(t.blockNum)) return null;
  if (typeof t.from !== "string" || !ADDRESS.test(t.from)) return null;
  const to = typeof t.to === "string" && ADDRESS.test(t.to) ? t.to.toLowerCase() : null;
  const value = t.rawContract?.value;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  const me = owner.toLowerCase();
  const from = t.from.toLowerCase();
  if (from !== me && to !== me) return null;
  const hash = t.hash.toLowerCase();
  const id = typeof t.uniqueId === "string" ? t.uniqueId.slice(0, 160) : null;
  if (!id) return null;
  const log = t.category === "erc20" ? /:log:(?:0x)?([0-9a-fA-F]+)/.exec(id) : null;
  const iso = t.metadata?.blockTimestamp;
  const time = typeof iso === "string" ? Math.floor(Date.parse(iso) / 1000) : NaN;
  return {
    id,
    hash,
    block: Number(BigInt(t.blockNum)),
    time: Number.isFinite(time) ? time : null,
    order: log ? Number.parseInt(log[1]!, id.includes(":log:0x") ? 16 : 10) : null,
    direction: from === me ? (to === me ? "self" : "out") : "in",
    from,
    to,
    raw: BigInt(value),
    internal: t.category === "internal",
    external: t.category === "external",
  };
}

/** Pauses before a page of the index is asked again. One refused page used to end the whole statement (2026-12-10). */
const RETRY_AFTER_MS = [1_000, 3_000];

/** A page of the index, asked up to three times. The day's budget being used up won't change in seconds. */
export async function withRetries<T>(
  read: () => Promise<T>,
  signal?: AbortSignal,
  pauses: readonly number[] = RETRY_AFTER_MS,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await read();
    } catch (error) {
      if (error instanceof BudgetExhaustedError || attempt >= pauses.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, pauses[attempt]));
    }
  }
}

/** One untrusted row of the backup index (ankr-index.ts); null when malformed or not this wallet's. */
export function parseBackupRow(r: Record<string, string>, owner: string): IndexRow | null {
  const number = (v: string | undefined) => (v && /^\d{1,15}$/.test(v) ? Number(v) : null);
  const block = number(r.block);
  const log = number(r.logIndex);
  if (block === null || log === null || !HASH.test(r.hash ?? "") || !/^\d{1,78}$/.test(r.value ?? "")) return null;
  if (!ADDRESS.test(r.from ?? "") || !ADDRESS.test(r.to ?? "")) return null;
  const me = owner.toLowerCase();
  const [from, to, hash] = [r.from!.toLowerCase(), r.to!.toLowerCase(), r.hash!.toLowerCase()];
  if (from !== me && to !== me) return null;
  return {
    id: `${hash}:log:${log}`,
    hash,
    block,
    time: number(r.time),
    order: log,
    direction: from === me ? (to === me ? "self" : "out") : "in",
    from,
    to,
    raw: BigInt(r.value!),
    internal: false,
    external: false,
  };
}

/** A token's transfers from Ankr's free index, in the shape `indexRows` gives. */
async function backupRows(chain: ChainConfig, owner: string, token: string, from: number, to: number, maxRows: number) {
  // Ankr lists every token of the wallet, so a few pages more than this token needs.
  const raw = await ankrTokenRows(chain, owner, token, from, to, Math.ceil(maxRows / PAGE) + 4);
  const rows = new Map<string, IndexRow>();
  let unreadable = 0;
  for (const r of raw) {
    const row = parseBackupRow(r, owner);
    if (!row) unreadable++;
    else if (row.block >= from && row.block <= to) rows.set(row.id, row);
  }
  return { rows: [...rows.values()], unreadable, coveredTo: to };
}

/** Runs `work` over the items a few at a time. */
async function pooled<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(READS_AT_ONCE, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!);
      }
    }),
  );
  return out;
}

/** The index rows of both directions between two blocks; `to` moves back when a side had more pages than allowed. */
async function indexRows(
  provider: Provider,
  owner: string,
  from: number,
  to: number,
  category: string[],
  extra: { contractAddresses?: string[]; other?: string },
  maxRows: number,
  signal?: AbortSignal,
): Promise<{ rows: IndexRow[]; unreadable: number; coveredTo: number }> {
  const maxPages = Math.max(1, Math.ceil(maxRows / PAGE));
  let coveredTo = to;
  let unreadable = 0;
  const side = async (mine: "fromAddress" | "toAddress") => {
    const items: IndexRow[] = [];
    let pageKey: string | undefined;
    let lastBlock = from - 1;
    for (let page = 0; page < maxPages; page++) {
      signal?.throwIfAborted();
      const request = {
        fromBlock: hex(from),
        toBlock: hex(to),
        category,
        order: "asc",
        excludeZeroValue: false,
        withMetadata: true,
        maxCount: hex(PAGE),
        [mine]: owner,
        ...(extra.contractAddresses ? { contractAddresses: extra.contractAddresses } : {}),
        ...(extra.other ? { [mine === "fromAddress" ? "toAddress" : "fromAddress"]: extra.other } : {}),
        ...(pageKey ? { pageKey } : {}),
      };
      const answer = await withRetries(() => assetTransfersPage(provider, request, { waitMs: 30_000 }), signal);
      for (const raw of answer.transfers) {
        const row = parseIndexRow(raw, owner);
        if (row) {
          items.push(row);
          lastBlock = Math.max(lastBlock, row.block);
        } else unreadable++;
      }
      pageKey = answer.pageKey;
      if (!pageKey) break;
    }
    // Cut off: the last block seen may be only half listed.
    if (pageKey) coveredTo = Math.min(coveredTo, lastBlock - 1);
    return items;
  };
  const [sent, received] = await Promise.all([side("fromAddress"), side("toAddress")]);
  const unique = new Map([...sent, ...received].map((r) => [r.id, r]));
  return { rows: [...unique.values()], unreadable, coveredTo };
}

/** The wallet's balance at a block; null when it can't be read (never an assumed zero). */
async function balanceAt(client: PublicClient, owner: string, token: string | null, block: number) {
  const blockNumber = BigInt(Math.max(0, block));
  const address = getAddress(owner);
  if (!token) return client.getBalance({ address, blockNumber }).catch(() => null);
  const contract = getAddress(token);
  const balance = await client
    .readContract({ address: contract, abi: erc20Abi, functionName: "balanceOf", args: [address], blockNumber })
    .catch(() => null);
  if (balance !== null) return balance;
  // Only a contract that didn't exist yet means "nothing held".
  const code = await client.getCode({ address: contract, blockNumber }).catch(() => null);
  return code === undefined || code === "0x" ? 0n : null;
}

interface Receipt {
  from?: unknown;
  to?: unknown;
  status?: unknown;
  transactionIndex?: unknown;
  gasUsed?: unknown;
  effectiveGasPrice?: unknown;
  l1Fee?: unknown;
  blobGasUsed?: unknown;
  blobGasPrice?: unknown;
}
const big = (v: unknown): bigint | null =>
  typeof v === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(v) ? BigInt(v) : null;

/** What a transaction cost: gas, plus the parts some networks add (L1 data fee, blob fee). Null when unreadable. */
export function feeOf(r: Receipt): bigint | null {
  const used = big(r.gasUsed);
  const price = big(r.effectiveGasPrice);
  if (used === null || price === null) return null;
  return used * price + (big(r.l1Fee) ?? 0n) + (big(r.blobGasUsed) ?? 0n) * (big(r.blobGasPrice) ?? 0n);
}

/**
 * The free nodes first. Some of them drop old receipts and answer "null" instead of an error, which is no proof that
 * there is none: the old-state node is asked before giving up.
 */
export async function receiptOf(
  clients: readonly Pick<PublicClient, "request">[],
  hash: string,
): Promise<Receipt | null> {
  for (const client of clients) {
    const receipt = (await client
      .request({ method: "eth_getTransactionReceipt", params: [hash as `0x${string}`] })
      .catch(() => null)) as Receipt | null;
    if (receipt && typeof receipt === "object") return receipt;
  }
  return null;
}

/**
 * The blocks where the blockchain counted more transactions from the wallet than the index listed. `gap(b)` (counted
 * minus listed, up to block b) only ever grows, so halving the range finds every step; parts without one are skipped.
 */
export async function findGapBlocks(
  from: number,
  to: number,
  missing: number,
  gap: (block: number) => Promise<number>,
): Promise<{ block: number; count: number }[]> {
  const found: { block: number; count: number }[] = [];
  let open = missing > 0 ? [{ lo: from - 1, hi: to, gLo: 0, gHi: missing }] : [];
  while (open.length) {
    const next: typeof open = [];
    const split = open.filter((s) => {
      if (s.hi - s.lo > 1) return true;
      found.push({ block: s.hi, count: s.gHi - s.gLo });
      return false;
    });
    const mids = await pooled(split, (s) => gap(Math.floor((s.lo + s.hi) / 2)));
    split.forEach((s, i) => {
      const mid = Math.floor((s.lo + s.hi) / 2);
      const g = mids[i]!;
      if (g > s.gLo) next.push({ lo: s.lo, hi: mid, gLo: s.gLo, gHi: g });
      if (s.gHi > g) next.push({ lo: mid, hi: s.hi, gLo: g, gHi: s.gHi });
    });
    open = next;
  }
  return found.sort((a, b) => a.block - b.block);
}

/** The second index's list holds every transaction the wallet sent, so one missing from it was sent by someone else. */
export const listKnowsAll = (known: number, counted: number | null) =>
  known > 0 && counted !== null && known >= counted;

interface UnlistedTx {
  hash: string;
  block: number;
  time: number | null;
  to: string | null;
  value: bigint;
}

/** Transactions the wallet sent that neither index lists (nearly always failed ones). */
async function unlistedTxs(
  client: PublicClient,
  nonceAt: (block: number) => Promise<number>,
  owner: string,
  range: { from: number; to: number; startNonce: number; missing: number },
  listed: ReadonlyMap<string, number>,
): Promise<{ txs: UnlistedTx[]; missing: number }> {
  const blocks = [...listed.values()].sort((a, b) => a - b);
  const listedUpTo = (b: number) => {
    let lo = 0;
    let hi = blocks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (blocks[mid]! <= b) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const gaps = await findGapBlocks(
    range.from,
    range.to,
    range.missing,
    async (b) => (await nonceAt(b)) - range.startNonce - listedUpTo(b),
  );
  const found = await pooled(gaps, async ({ block, count }) => {
    const full = await client.getBlock({ blockNumber: BigInt(block), includeTransactions: true }).catch(() => null);
    if (!full) return { txs: [], unread: count };
    // Fewer than counted is fine once the whole block was read: the count also goes up without a transaction of the
    // wallet's own (a contract it created, or an EIP-7702 permission someone else sent), which costs it nothing.
    const txs = full.transactions
      .filter((t) => t.from.toLowerCase() === owner && !listed.has(t.hash.toLowerCase()))
      .map((t) => ({
        hash: t.hash.toLowerCase(),
        block,
        time: Number(full.timestamp),
        to: t.to?.toLowerCase() ?? null,
        value: t.value,
      }));
    return { txs, unread: 0 };
  });
  return { txs: found.flatMap((f) => f.txs), missing: found.reduce((n, f) => n + f.unread, 0) };
}

export async function evmStatementData(
  chain: ChainConfig,
  wallet: string,
  token: string | null,
  fromBlock: bigint,
  toBlock: bigint,
  limits: StatementLimits,
): Promise<StatementData | { tooLarge: number } | null> {
  const provider = alchemyProvider(chain);
  const old = await oldStateClient(chain);
  if (!provider || !old) return null;
  const client = getEvmClient(chain);
  const owner = getAddress(wallet.toLowerCase()).toLowerCase();
  const asset = token?.toLowerCase() ?? null;
  const from = Number(fromBlock);
  const to = Number(toBlock);
  const wrapped =
    asset !== null && CLASSIC_WRAPPED.has(chain.key) && knownContract(chain.key, asset)?.kind === "wrapped";

  // Two cheap reads first: a wallet far over the limit is told so before anything else is read.
  const nonceAt = (block: number) =>
    old.getTransactionCount({ address: getAddress(owner), blockNumber: BigInt(Math.max(0, block)) });
  if (!asset) {
    const [a, b] = await Promise.all([nonceAt(from - 1), nonceAt(to)]).catch(() => [0, 0]);
    if (b! - a! > limits.maxTransfers) return { tooLarge: b! - a! };
  }

  const [main, wraps] = await Promise.all([
    asset
      ? indexRows(
          provider,
          owner,
          from,
          to,
          ["erc20"],
          { contractAddresses: [asset] },
          limits.maxTransfers,
          limits.signal,
        ).catch(async (error: unknown) => {
          // Not for the wrapped coin: its deposits and withdrawals are coin movements, which only Alchemy lists.
          if (limits.signal?.aborted || wrapped) throw error;
          return backupRows(chain, owner, asset, from, to, limits.maxTransfers).catch(() => Promise.reject(error));
        })
      : indexRows(provider, owner, from, to, ["external", "internal"], {}, limits.maxTransfers, limits.signal),
    wrapped
      ? indexRows(
          provider,
          owner,
          from,
          to,
          ["external", "internal"],
          { other: asset },
          limits.maxTransfers,
          limits.signal,
        )
      : null,
  ]);
  let coveredTo = Math.min(main.coveredTo, wraps?.coveredTo ?? to);
  let rows = [
    ...main.rows,
    // Coins sent to the wrapped-coin contract come back as tokens, and the other way round.
    ...(wraps?.rows ?? [])
      .filter((r) => r.raw > 0n)
      .map((r): IndexRow =>
        r.direction === "out"
          ? { ...r, direction: "in", from: asset!, to: owner, wrap: "wrap" }
          : { ...r, direction: "out", from: owner, to: asset, wrap: "unwrap" },
      ),
  ].sort((a, b) => a.block - b.block);
  if (rows.length > limits.maxTransfers) coveredTo = Math.min(coveredTo, rows[limits.maxTransfers]!.block - 1);
  rows = rows.filter((r) => r.block <= coveredTo);

  limits.signal?.throwIfAborted();
  limits.onStep?.("balances", rows.length);
  const balance = async (block: number) => {
    const read = await balanceAt(old, owner, asset, block);
    if (read !== null) return read;
    const free = await freeOldStateClient(chain).catch(() => null);
    return free ? balanceAt(free, owner, asset, block) : null;
  };
  const [opening, closing] = await Promise.all([balance(from - 1), balance(coveredTo)]);

  limits.signal?.throwIfAborted();
  limits.onStep?.("fees");
  // Transactions the wallet may have paid for, with the block and time the index gave.
  const candidates = new Map<string, IndexRow>();
  for (const r of rows)
    if (asset || (r.external && r.from === owner)) candidates.set(r.hash, candidates.get(r.hash) ?? r);

  // How many transactions the blockchain counted for the wallet in the period.
  const [startNonce, endNonce] =
    coveredTo >= from && (!asset || candidates.size > LIST_WORTH_IT)
      ? await Promise.all([nonceAt(from - 1), nonceAt(coveredTo)]).catch(() => [null, null])
      : [0, 0];
  const counted = startNonce === null || endNonce === null ? null : endNonce - startNonce;

  // Busy wallets: the second index gives 1,000 transactions with their fees at once, failed ones too.
  const known = new Map<string, AnkrSentTx>();
  if (
    ONE_PART_FEES.has(chain.key) &&
    // A few token rows of a very busy wallet: their receipts are fewer than its transaction list's pages.
    (counted ?? 0) <= limits.maxTransfers &&
    (candidates.size > LIST_WORTH_IT || (!asset && (counted ?? 0) - candidates.size > SEARCH_WORTH_IT))
  ) {
    const pages = Math.ceil(limits.maxTransfers / PAGE) + 2;
    for (const t of await ankrSentTxs(chain, owner, from, coveredTo, pages)) known.set(t.hash, t);
  }

  let extra: { txs: UnlistedTx[]; missing: number } = { txs: [], missing: 0 };
  if (!asset && coveredTo >= from) {
    const listed = new Map([...candidates].map(([hash, r]) => [hash, r.block]));
    for (const t of known.values()) listed.set(t.hash, t.block);
    const missing = counted === null ? 1 : counted - listed.size;
    if (missing > 0)
      extra =
        counted === null || missing > limits.maxRecovered
          ? { txs: [], missing }
          : await unlistedTxs(client, nonceAt, owner, { from, to: coveredTo, startNonce: startNonce!, missing }, listed)
              // The search couldn't finish: still missing, never forgotten.
              .catch(() => ({ txs: [], missing }));
  }

  const sent: StatementSentTx[] = [];
  const movements: StatementMovement[] = [...rows];
  const addUnlisted = (t: UnlistedTx, failed: boolean) => {
    if (t.value === 0n || failed) return;
    movements.push({
      id: `${t.hash}:external`,
      hash: t.hash,
      block: t.block,
      time: t.time,
      order: null,
      direction: t.to === owner ? "self" : "out",
      from: owner,
      to: t.to,
      raw: t.value,
      internal: false,
    });
  };
  const toRead: { tx: UnlistedTx; listed: boolean }[] = extra.txs.map((tx) => ({ tx, listed: false }));
  // Every transaction the wallet sent is in the second index: one that isn't there was paid for by someone else.
  // Only when that index was asked: an empty list proves nothing (it once hid the fees of every small token statement).
  const allKnown = listKnowsAll(known.size, counted);
  for (const [hash, r] of candidates) {
    if (known.get(hash)?.fee != null) continue;
    if (asset && allKnown && !known.has(hash)) continue;
    toRead.push({ tx: { hash, block: r.block, time: r.time, to: r.to, value: 0n }, listed: true });
  }
  for (const t of known.values()) {
    if (asset && !candidates.has(t.hash)) continue;
    const listed = candidates.has(t.hash);
    if (t.fee === null) {
      if (!listed) toRead.push({ tx: t, listed });
      continue;
    }
    sent.push({
      hash: t.hash,
      block: t.block,
      time: t.time,
      txIndex: t.txIndex,
      fee: t.fee,
      failed: t.failed,
      to: t.to,
    });
    if (!listed) addUnlisted(t, t.failed);
  }
  await pooled(toRead, async ({ tx, listed }) => {
    limits.signal?.throwIfAborted();
    const receipt = await receiptOf([client, old], tx.hash);
    // A token can be moved by someone else's transaction: that fee isn't the wallet's. Without a receipt nobody knows
    // who paid, so a token the wallet sent counts as a fee that couldn't be read, never as no fee.
    if (asset && (receipt ? String(receipt.from).toLowerCase() !== owner : candidates.get(tx.hash)?.from !== owner))
      return;
    const index = big(receipt?.transactionIndex);
    const failed = receipt?.status === "0x0";
    sent.push({
      hash: tx.hash,
      block: tx.block,
      time: tx.time,
      txIndex: index === null ? null : Number(index),
      fee: receipt ? feeOf(receipt) : null,
      failed,
      to: tx.to,
    });
    if (!listed && receipt) addUnlisted(tx, failed);
  });

  return {
    movements,
    sent,
    opening,
    closing,
    coveredTo: BigInt(coveredTo),
    movementsComplete: coveredTo === to && main.unreadable === 0 && (wraps?.unreadable ?? 0) === 0,
    missingTxs: extra.missing,
  };
}
