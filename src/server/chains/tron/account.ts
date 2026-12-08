import "server-only";
import { z } from "zod";
import type { TronChainConfig } from "@/config/tron";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { isTronAddress, tronToEvmHex } from "@/lib/chains/tron-address";
import type { ChainBalances, RawTokenBalance } from "@/lib/chains/types";
import { type TokenDetails, tokenDetails } from "@/server/tokens/registry";
import { erc20Abi } from "viem";
import { getTronPrices } from "./prices";
import { getTronClient, tronGridIndex, tronWallet } from "./providers";

/**
 * A Tron account for the address page (step 1 part B): TRX, staked TRX, energy and bandwidth, and TRC-20 balances.
 *
 * - TRX, staking and resources: Tron's HTTP API (getaccount, getaccountresource), free nodes.
 * - The TRC-20 list: TronGrid's free index (/v1/accounts/{address}, every TRC-20 the account holds). Without it
 *   (TronGrid busy or refusing; it is strict without a key) the common tokens are read one by one, and the page says
 *   only common tokens were checked.
 * - Token names: the shared token registry (memory, database, then the contract), keyed by the 20-byte hex form.
 *
 * Cost per uncached page: 2 HTTP reads + 1 TronGrid read (fallback: 10 balanceOf calls), plus 3 contract reads for
 * each token the registry doesn't know yet (at most MAX_TOKENS).
 */
const MAX_TOKENS = 60;

export interface TronResources {
  /** Never sent TRX or a token: Tron hasn't created the account yet. */
  activated: boolean;
  /** TRX staked for energy or bandwidth (Stake 2.0), in sun. */
  stakedSun: string;
  /** TRX being unstaked (waiting period), in sun. */
  unstakingSun: string;
  energy: { used: number; limit: number };
  /** Free daily bandwidth plus bandwidth from staking. */
  bandwidth: { used: number; limit: number };
}

export interface TronAccount {
  balances: ChainBalances<"tron">;
  resources: TronResources;
  /**
   * USD prices from SunSwap v2 (part B2), keyed "native" and by the token's lower-case 20-byte hex form; null when
   * they couldn't be read. Tokens without a deep enough pool have no entry.
   */
  prices: Record<string, number> | null;
}

const int = z.number().int().nonnegative();
const accountAnswer = z.object({
  balance: int.optional(),
  frozenV2: z.array(z.object({ type: z.string().optional(), amount: int.optional() })).optional(),
  unfrozenV2: z.array(z.object({ unfreeze_amount: int.optional() })).optional(),
});
const resourceAnswer = z.object({
  freeNetUsed: int.optional(),
  freeNetLimit: int.optional(),
  NetUsed: int.optional(),
  NetLimit: int.optional(),
  EnergyUsed: int.optional(),
  EnergyLimit: int.optional(),
});
/** TronGrid: `trc20` is a list of one-key maps, contract (base58) → raw balance. */
const indexAnswer = z.object({
  success: z.boolean().optional(),
  data: z
    .array(
      z.object({
        trc20: z.array(z.record(z.string(), z.string())).optional(),
      }),
    )
    .max(1),
});

const isEmpty = (value: unknown) =>
  typeof value === "object" && value !== null && Object.keys(value as object).length === 0;
const sum = (values: (number | undefined)[]) => values.reduce<bigint>((s, v) => s + BigInt(v ?? 0), 0n);

/** Every TRC-20 the account holds (raw balances above zero), from TronGrid's index; null when it can't be read. */
async function indexedTokens(chain: TronChainConfig, address: string): Promise<Map<string, bigint> | null> {
  const answer = await tronGridIndex(chain, `/v1/accounts/${address}`).catch(() => null);
  const parsed = indexAnswer.safeParse(answer);
  if (!parsed.success || parsed.data.success === false) return null;
  const out = new Map<string, bigint>();
  for (const entry of parsed.data.data[0]?.trc20 ?? []) {
    for (const [token, raw] of Object.entries(entry)) {
      if (!isTronAddress(token) || !/^\d{1,78}$/.test(raw)) continue;
      const balance = BigInt(raw);
      if (balance > 0n) out.set(token, balance);
    }
  }
  return out;
}

/** The common tokens' balances, one balanceOf each (sent as one JSON-RPC batch). */
async function commonTokenBalances(chain: TronChainConfig, address: string): Promise<Map<string, bigint>> {
  const client = getTronClient(chain);
  const owner = tronToEvmHex(address);
  const answers = await Promise.all(
    chain.commonTokens.map((token) =>
      client
        .readContract({ address: tronToEvmHex(token), abi: erc20Abi, functionName: "balanceOf", args: [owner] })
        .catch(() => null),
    ),
  );
  const out = new Map<string, bigint>();
  chain.commonTokens.forEach((token, i) => {
    const balance = answers[i];
    if (typeof balance === "bigint" && balance > 0n) out.set(token, balance);
  });
  return out;
}

/** Name, symbol and decimals of TRC-20 contracts (20-byte hex keys), read from the contracts. */
export function tronTokenReader(chain: TronChainConfig) {
  const client = getTronClient(chain);
  return async (hexes: string[]) => {
    const out = new Map<string, TokenDetails | null>();
    await Promise.all(
      hexes.map(async (hex) => {
        const address = hex as `0x${string}`;
        const [name, symbol, decimals] = await Promise.all(
          (["name", "symbol", "decimals"] as const).map((functionName) =>
            client.readContract({ address, abi: erc20Abi, functionName }).catch(() => null),
          ),
        );
        const dec = Number(decimals);
        out.set(
          hex,
          symbol === null || decimals === null || !Number.isInteger(dec) || dec < 0 || dec > 255
            ? null
            : {
                name: sanitizeTokenText(name ?? "", 64),
                symbol: sanitizeTokenText(symbol, 32),
                decimals: dec,
              },
        );
      }),
    );
    return out;
  };
}

export async function getTronAccount(chain: TronChainConfig, address: string): Promise<TronAccount> {
  if (!isTronAddress(address)) throw new Error("not a Tron address");
  const [accountRaw, resourceRaw, indexed] = await Promise.all([
    tronWallet(chain, "/wallet/getaccount", { address, visible: true }),
    tronWallet(chain, "/wallet/getaccountresource", { address, visible: true }).catch(() => ({})),
    indexedTokens(chain, address),
  ]);
  const activated = !isEmpty(accountRaw);
  const account = activated ? accountAnswer.parse(accountRaw) : {};
  const resource = resourceAnswer.safeParse(resourceRaw);
  const r = resource.success ? resource.data : {};

  // An account Tron hasn't created can't hold anything: no token reads.
  const held = !activated ? new Map<string, bigint>() : (indexed ?? (await commonTokenBalances(chain, address)));
  const ranked = [...held.entries()];
  // The common tokens first (USDT leads), then the rest; very large lists are cut and marked "truncated".
  const commonRank = (token: string) => {
    const i = chain.commonTokens.indexOf(token);
    return i < 0 ? chain.commonTokens.length : i;
  };
  ranked.sort((a, b) => commonRank(a[0]) - commonRank(b[0]));
  const kept = ranked.slice(0, MAX_TOKENS);
  const hexOf = new Map(kept.map(([token]) => [token, tronToEvmHex(token).toLowerCase()]));
  const details = await tokenDetails("tron", [...hexOf.values()], tronTokenReader(chain));

  const tokens: RawTokenBalance[] = kept.map(([token, balance]) => {
    const info = details.get(hexOf.get(token)!) ?? null;
    return {
      address: token,
      balance: { raw: balance.toString(), decimals: info?.decimals ?? 0 },
      info,
    };
  });

  const priced = tokens.flatMap((t) => (t.info ? [{ address: t.address, decimals: t.info.decimals }] : []));
  const read = activated ? await getTronPrices(chain, priced).catch(() => null) : null;
  const prices: Record<string, number> | null = read && {
    ...(read.native ? { native: read.native.usd } : {}),
    ...Object.fromEntries([...read.tokens].map(([address, q]) => [tronToEvmHex(address).toLowerCase(), q.usd])),
  };

  return {
    prices,
    balances: {
      chain: chain.key,
      native: { raw: String(account.balance ?? 0), decimals: chain.nativeDecimals },
      tokens,
      coverage: indexed === null && activated ? "common-only" : ranked.length > MAX_TOKENS ? "truncated" : "full",
      ...(ranked.length > MAX_TOKENS ? { checkedEntries: MAX_TOKENS } : {}),
    },
    resources: {
      activated,
      stakedSun: sum((account.frozenV2 ?? []).map((f) => f.amount)).toString(),
      unstakingSun: sum((account.unfrozenV2 ?? []).map((u) => u.unfreeze_amount)).toString(),
      energy: { used: r.EnergyUsed ?? 0, limit: r.EnergyLimit ?? 0 },
      bandwidth: {
        used: (r.freeNetUsed ?? 0) + (r.NetUsed ?? 0),
        limit: (r.freeNetLimit ?? 0) + (r.NetLimit ?? 0),
      },
    },
  };
}
