import "server-only";
import { type Hex, decodeAbiParameters, erc20Abi, getAddress, pad, zeroAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type V4PoolFact, type V4Pools, sortV4Pools } from "@/lib/security/v4-pools";
import { assetTransfersPage } from "./alchemy-transfers";
import { chainDex } from "./dex";
import { getOnchainPrices } from "./prices";
import { alchemyProvider, getEvmClient, logsClient } from "./providers";
import {
  type PoolKey,
  V4_EVENTS,
  hasHooks,
  poolId,
  positionManagerAbi,
  stateViewAbi,
  v4Deployments,
} from "./uniswap-v4";
import { type Quote, type V4Candidate, readV4Candidates, v4Candidates } from "./v4-prices";

/**
 * A token's Uniswap v4 pools for the Market tab (Phase 3 step 7). Found two ways:
 *  - the standard hook-free pools against the chain's stablecoins and its coin (one StateView multicall);
 *  - pools the token was recently traded or added in: its newest transfers to or from the PoolManager (Alchemy's
 *    transfer index, or the last few thousand blocks of logs without it), the PoolManager's events in those
 *    transactions, and each pool's key (from its Initialize event, or from the PositionManager, checked against the
 *    pool id; or, for pools the PositionManager doesn't know, from one Initialize log search by pool id).
 * Hook-free pools paired with a stablecoin or the coin are priced and depth-tested like the price engine's; pools with
 * hooks are listed and labelled, never priced.
 *
 * Cost: 2 transfer-index pages (240 CU) or 2 log searches, up to 6 receipts, at most 1 more log search, and 3–4
 * multicalls.
 */
const RECENT_TRANSFERS = 20;
const MAX_RECEIPTS = 6;
const LOG_BLOCKS = 3_000n;
/** Pools named only by id whose Initialize event is searched for. */
const MAX_UNNAMED = 8;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Transaction hashes of the token's newest transfers to or from the PoolManager. */
async function recentHashes(chain: ChainConfig, token: string, poolManager: string): Promise<string[] | null> {
  const provider = alchemyProvider(chain);
  if (provider) {
    const base = {
      category: ["erc20"],
      contractAddresses: [token],
      order: "desc",
      excludeZeroValue: true,
      withMetadata: false,
      maxCount: `0x${RECENT_TRANSFERS.toString(16)}`,
    };
    const pages = await Promise.all([
      assetTransfersPage(provider, { ...base, fromAddress: poolManager }),
      assetTransfersPage(provider, { ...base, toAddress: poolManager }),
    ]);
    const list = pages
      .flatMap((p) => p.transfers)
      .map((t) => t as { hash?: unknown; blockNum?: unknown })
      .filter((t) => typeof t.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(t.hash))
      .sort((a, b) => Number.parseInt(String(b.blockNum), 16) - Number.parseInt(String(a.blockNum), 16));
    return [...new Set(list.map((t) => String(t.hash)))];
  }
  const client = logsClient(chain);
  const head = await client.getBlockNumber();
  const range = { fromBlock: `0x${(head > LOG_BLOCKS ? head - LOG_BLOCKS : 0n).toString(16)}`, toBlock: "latest" };
  const pm = pad(getAddress(poolManager) as Hex);
  const sides = await Promise.all(
    [
      [TRANSFER_TOPIC, pm, null],
      [TRANSFER_TOPIC, null, pm],
    ].map(
      (topics) =>
        client.request({
          method: "eth_getLogs",
          params: [{ address: getAddress(token), ...range, topics } as never],
        }) as Promise<{ transactionHash: string; blockNumber: string }[]>,
    ),
  );
  return [
    ...new Set(
      sides
        .flat()
        .sort((a, b) => Number.parseInt(b.blockNumber, 16) - Number.parseInt(a.blockNumber, 16))
        .map((l) => l.transactionHash),
    ),
  ];
}

/** Pool keys named in those transactions: from Initialize events directly, else from the PositionManager. */
async function recentKeys(chain: ChainConfig, token: string): Promise<{ keys: PoolKey[]; searched: boolean }> {
  const deployment = v4Deployments[chain.key]!;
  const hashes = await recentHashes(chain, token, deployment.poolManager).catch(() => null);
  if (hashes === null) return { keys: [], searched: false };
  const client = getEvmClient(chain);
  const receipts = await Promise.all(
    hashes.slice(0, MAX_RECEIPTS).map((h) => client.getTransactionReceipt({ hash: h as Hex }).catch(() => null)),
  );
  const pm = deployment.poolManager.toLowerCase();
  const known = new Map<string, PoolKey>();
  const unnamed = new Set<string>();
  const readInitialize = (log: { topics: readonly (string | null)[]; data: string }) => {
    const [, id, c0, c1] = log.topics;
    if (!id || !c0 || !c1) return;
    try {
      const [fee, tickSpacing, hooks] = decodeAbiParameters(
        [{ type: "uint24" }, { type: "int24" }, { type: "address" }],
        log.data as Hex,
      );
      const key = {
        currency0: getAddress(`0x${c0.slice(26)}`),
        currency1: getAddress(`0x${c1.slice(26)}`),
        fee,
        tickSpacing,
        hooks: getAddress(hooks),
      };
      if (poolId(key) === id) known.set(id, key);
    } catch {
      // A malformed event: ignored.
    }
  };
  for (const receipt of receipts)
    for (const log of receipt?.logs ?? []) {
      if (log.address.toLowerCase() !== pm) continue;
      const [topic0, id] = log.topics;
      if (!id) continue;
      if (topic0 === V4_EVENTS.initialize) readInitialize(log);
      else if (topic0 === V4_EVENTS.swap || topic0 === V4_EVENTS.modifyLiquidity) unnamed.add(id);
    }
  const ask = [...unnamed].filter((id) => !known.has(id));
  if (ask.length > 0) {
    const answers = await client.multicall({
      allowFailure: true,
      contracts: ask.map((id) => ({
        address: getAddress(deployment.positionManager),
        abi: positionManagerAbi,
        functionName: "poolKeys" as const,
        args: [id.slice(0, 52) as Hex] as const,
      })),
    });
    ask.forEach((id, i) => {
      const r = answers[i];
      if (r?.status !== "success") return;
      const [currency0, currency1, fee, tickSpacing, hooks] = r.result;
      const key = { currency0, currency1, fee, tickSpacing, hooks };
      // The PositionManager keeps only a 25-byte prefix: the full id must match.
      if (poolId(key) === id) known.set(id, key);
    });
  }
  // Pools the PositionManager doesn't know (liquidity added another way, common with hooks): their Initialize event,
  // found by pool id in one log search over the PoolManager's whole life.
  const still = ask.filter((id) => !known.has(id)).slice(0, MAX_UNNAMED);
  if (still.length > 0) {
    const logs = (await logsClient(chain)
      .request({
        method: "eth_getLogs",
        params: [
          {
            address: getAddress(deployment.poolManager),
            fromBlock: "0x0",
            toBlock: "latest",
            topics: [V4_EVENTS.initialize, still],
          } as never,
        ],
      })
      .catch(() => [])) as { topics: (string | null)[]; data: string }[];
    for (const log of Array.isArray(logs) ? logs : []) readInitialize(log);
  }
  const t = token.toLowerCase();
  return {
    keys: [...known.values()].filter((k) => k.currency0.toLowerCase() === t || k.currency1.toLowerCase() === t),
    searched: true,
  };
}

export async function getEvmV4Pools(chain: ChainConfig, token: string): Promise<V4Pools | null> {
  const deployment = v4Deployments[chain.key];
  if (!deployment) return null;
  const client = getEvmClient(chain);
  const address = getAddress(token);
  const [decimalsAnswer, prices, recent] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "decimals" }).catch(() => null),
    getOnchainPrices(client, chain, []).catch(() => null),
    recentKeys(chain, address).catch(() => ({ keys: [] as PoolKey[], searched: false })),
  ]);
  if (decimalsAnswer === null) return { chain: chain.key, token: address, pools: [], recentSearched: recent.searched };
  const decimals = Number(decimalsAnswer);
  const tokenInfo = { address, decimals };

  // Every key to read: the standard hook-free ones (kept only if they exist) and the recent ones.
  const standard = v4Candidates(chain, [tokenInfo]);
  const quoteOf = new Map<string, Quote>(standard.map((c) => [c.quote.currency.toLowerCase(), c.quote]));
  const keys = new Map<string, PoolKey>();
  for (const c of standard) keys.set(poolId(c.key), c.key);
  for (const k of recent.keys) keys.set(poolId(k), k);
  const ids = [...keys.keys()];
  const slots = await client.multicall({
    allowFailure: true,
    contracts: ids.map((id) => ({
      address: getAddress(deployment.stateView),
      abi: stateViewAbi,
      functionName: "getSlot0" as const,
      args: [id as Hex] as const,
    })),
  });
  const live = ids.flatMap((id, i) => {
    const r = slots[i];
    return r?.status === "success" && r.result[0] > 0n ? [{ id, key: keys.get(id)!, lpFee: r.result[3] }] : [];
  });

  // Prices for hook-free pools paired with a stablecoin or the coin.
  const wrapped = chainDex[chain.key].quotes.find((q) => q.role === "wrapped-native")!;
  const quoteUsd = new Map<string, number>(
    chainDex[chain.key].quotes.filter((q) => q.role === "stable").map((q) => [q.address.toLowerCase(), 1]),
  );
  if (prices?.native) quoteUsd.set(wrapped.address.toLowerCase(), prices.native.usd);
  const other = (k: PoolKey) => (k.currency0.toLowerCase() === address.toLowerCase() ? k.currency1 : k.currency0);
  const candidates: V4Candidate[] = live.flatMap(({ key }) => {
    const quote = quoteOf.get(other(key).toLowerCase());
    return quote && !hasHooks(key) ? [{ token: tokenInfo, quote, key }] : [];
  });
  const read = await readV4Candidates(client, chain, candidates, quoteUsd).catch(() => []);
  const readOf = new Map<string, (typeof read)[number]>(read.map((r) => [poolId(r.candidate.key), r]));

  // Symbols of the other currencies.
  const others = [...new Set(live.map(({ key }) => other(key).toLowerCase()))].filter((a) => a !== zeroAddress);
  const symbols = await client.multicall({
    allowFailure: true,
    contracts: others.map((a) => ({ address: getAddress(a), abi: erc20Abi, functionName: "symbol" as const })),
  });
  const symbolOf = new Map(
    others.map((a, i) => {
      const r = symbols[i];
      return [a, r?.status === "success" ? sanitizeTokenText(r.result, 24) || "?" : "?"];
    }),
  );

  const pools: V4PoolFact[] = live.map(({ id, key, lpFee }) => {
    const pairedAddress = other(key);
    const isCoin = pairedAddress.toLowerCase() === zeroAddress;
    const r = readOf.get(id);
    const status: V4PoolFact["status"] = hasHooks(key)
      ? "hooks"
      : !r
        ? "other-pair"
        : r.depthUsd === null
          ? "untested"
          : r.depthUsd > 0
            ? "priced"
            : "thin";
    return {
      id,
      fee: lpFee,
      tickSpacing: key.tickSpacing,
      hooks: hasHooks(key) ? getAddress(key.hooks) : null,
      paired: {
        address: isCoin ? null : getAddress(pairedAddress),
        symbol: isCoin ? chain.nativeSymbol : (symbolOf.get(pairedAddress.toLowerCase()) ?? "?"),
      },
      priceUsd: status === "priced" ? r!.usd : null,
      depthUsd: r ? r.depthUsd : null,
      status,
    };
  });
  return { chain: chain.key, token: address, pools: sortV4Pools(pools), recentSearched: recent.searched };
}
