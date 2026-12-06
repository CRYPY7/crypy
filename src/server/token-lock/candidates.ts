import "server-only";
import { erc20Abi, getAddress } from "viem";
import { lockFor } from "@/config/token-creator";
import { V2_POOLS, dexOptions, v2PairAddress } from "@/lib/token-creator/onchain";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { type TcChain, tcChain, tcClient } from "@/server/token-creator/networks";
import { createdBy } from "@/server/token-creator/store";
import { tokenMeta } from "./state";

/**
 * The lock form's token picker: what a connected wallet could lock on one network, read from the chain.
 *  - "crypy": tokens the wallet created with CRYPY's Token Creator (the factories' TokenCreated events, as saved by the
 *    event reader), and the v2 pool tokens of each against the network's main coins, when the wallet holds them;
 *  - "lp": v2 pool tokens the wallet holds (for its CRYPY tokens and its other tokens, by address arithmetic: no index);
 *  - "wallet": tokens from the wallet's balances, read by the caller through the address pages' cached balance service
 *    (counted as a deep check, like opening the wallet's page) and passed in here.
 * Balances, supplies and "already locked" totals come from multicalls. Names are third-party text, sanitized by
 * tokenMeta. Nothing here is trusted for the lock itself: the form checks the picked token like a typed address.
 */

export interface LockCandidate {
  token: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string;
  /** The wallet's balance (raw); "0" for a CRYPY token the wallet no longer holds. */
  balance: string;
  kind: "token" | "lp";
  /** Created by this wallet with CRYPY's Token Creator. */
  crypy: boolean;
  /** v2 pool tokens: the two tokens' symbols and the exchange (when it is the network's main v2 exchange). */
  lp: { symbol0: string; symbol1: string; exchange: string | null } | null;
  /** LP of one of the wallet's CRYPY tokens: that token. */
  pairOf: string | null;
  /** Total held by CRYPY's lock contract for this token (raw); null when unknown or no lock contract. */
  locked: string | null;
  /** Where it was found. */
  from: ("crypy" | "lp" | "wallet")[];
}

/** Stablecoins a pool is often paired with, besides the wrapped coin (mainnets only; well-known public addresses). */
const STABLES: Partial<Record<string, `0x${string}`[]>> = {
  bsc: ["0x55d398326f99059fF775485246999027B3197955", "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"],
  ethereum: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
};

/** At most this many created tokens and wallet tokens are paired (keeps one multicall small). */
const MAX_CREATED = 20;
const MAX_WALLET = 30;

export async function lockCandidates(
  chainKey: string,
  wallet: string,
  walletTokens: readonly string[] = [],
): Promise<LockCandidate[] | null> {
  const chain = tcChain(chainKey);
  if (!chain) return null;
  const me = getAddress(wallet);
  const created = (await createdBy(me))
    .filter((row) => row.chain === chain.key)
    .slice(0, MAX_CREATED)
    .map((row): string => getAddress(row.token));
  const held = [...new Set(walletTokens.map((t): string => getAddress(t)))]
    .filter((t) => !created.includes(t))
    .slice(0, MAX_WALLET);

  // Pools of each token against the coin and the stablecoins on every v2 exchange of the network, fixed in advance by
  // CREATE2 (exist or not).
  const coin = V2_POOLS[chain.key];
  const bases = coin ? [coin.wrapped, ...(STABLES[chain.key] ?? [])] : [];
  const exchanges = dexOptions(chain.key).flatMap((d) =>
    d.kind === "v2" && d.factory && d.initCodeHash
      ? [{ name: d.name, factory: d.factory, initCodeHash: d.initCodeHash }]
      : [],
  );
  const pairs = new Map<string, { token: string; exchange: string }>(); // pair → its token and exchange
  for (const token of [...created, ...held])
    for (const ex of exchanges)
      for (const base of bases)
        if (base.toLowerCase() !== token.toLowerCase())
          pairs.set(v2PairAddress(ex, token, base), { token, exchange: ex.name });

  const addresses = [...new Set([...created, ...held, ...pairs.keys()])];
  const balances = await balancesOf(chain, addresses, me);
  const keep = addresses.filter((a) => created.includes(a) || (balances.get(a) ?? 0n) > 0n);
  if (keep.length === 0) return [];
  const [metas, locked] = await Promise.all([tokenMeta(chain, keep), lockedTotals(chain, keep)]);

  return keep.flatMap((address): LockCandidate[] => {
    const meta = metas.get(address.toLowerCase());
    if (!meta) return [];
    const pair = pairs.get(address);
    const pairOf = pair?.token ?? null;
    const isLp = meta.lp !== null;
    const crypy = created.includes(address);
    const from: LockCandidate["from"] = [];
    if (crypy || (pairOf && created.includes(pairOf))) from.push("crypy");
    if (isLp) from.push("lp");
    if (held.includes(address)) from.push("wallet");
    return [
      {
        token: address,
        name: meta.name,
        symbol: meta.symbol,
        decimals: meta.decimals,
        totalSupply: meta.totalSupply,
        balance: String(balances.get(address) ?? 0n),
        kind: isLp ? "lp" : "token",
        crypy,
        lp: meta.lp ? { symbol0: meta.lp.symbol0, symbol1: meta.lp.symbol1, exchange: pair?.exchange ?? null } : null,
        pairOf: pairOf && created.includes(pairOf) ? pairOf : null,
        locked: locked.get(address) ?? null,
        from,
      },
    ];
  });
}

async function balancesOf(chain: TcChain, tokens: string[], wallet: `0x${string}`): Promise<Map<string, bigint>> {
  const out = new Map<string, bigint>();
  if (tokens.length === 0) return out;
  const results = await tcClient(chain).multicall({
    allowFailure: true,
    contracts: tokens.map(
      (address) =>
        ({ address: address as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [wallet] }) as const,
    ),
  });
  tokens.forEach((t, n) => {
    const r = results[n];
    if (r?.status === "success") out.set(t, r.result);
  });
  return out;
}

async function lockedTotals(chain: TcChain, tokens: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const lock = lockFor(chain.key);
  if (!lock) return out;
  const results = await tcClient(chain)
    .multicall({
      allowFailure: true,
      contracts: tokens.map(
        (t) => ({ address: lock, abi: lockAbi, functionName: "totalLocked", args: [t as `0x${string}`] }) as const,
      ),
    })
    .catch(() => []);
  tokens.forEach((t, n) => {
    const r = results[n];
    if (r?.status === "success") out.set(t, String(r.result));
  });
  return out;
}
