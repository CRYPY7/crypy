/**
 * Small on-chain facts about CRYPY-made tokens, pure and browser-safe (unit-tested in token-creator-onchain.test.ts):
 * template ids, runtime-code comparison with immutable values masked out, the TokenCreated event, and the v2 pool
 * address of a token (for "mark your trading pool" after creation).
 */
import {
  type Hex,
  decodeEventLog,
  encodePacked,
  getAddress,
  getContractAddress,
  hexToString,
  keccak256,
  stringToHex,
} from "viem";
import { TEMPLATE_IDS, type TcChainKey, type TokenKind } from "@/config/token-creator";
import { standardFactoryAbi } from "./abi.generated";

/** bytes32 template id as the factory emits it ("CRYPY_STANDARD_V1", right-padded with zeros). */
export function templateTopic(kind: TokenKind): Hex {
  return stringToHex(TEMPLATE_IDS[kind], { size: 32 });
}

export function kindOfTemplate(topic: string): TokenKind | null {
  let name: string;
  try {
    name = hexToString(topic as Hex, { size: 32 }).replace(/\0+$/, "");
  } catch {
    return null;
  }
  if (name === TEMPLATE_IDS.standard) return "standard";
  if (name === TEMPLATE_IDS.tax) return "tax";
  return null;
}

/**
 * True when `code` is the template's runtime code, byte for byte, except inside the immutable ranges (values set by
 * the constructor: name hash, decimals-derived amounts, chain id…), which must still have the template's length.
 */
export function matchesTemplate(
  code: string,
  template: { runtime: string; immutables: readonly (readonly number[])[] },
): boolean {
  const a = code.toLowerCase().replace(/^0x/, "");
  const b = template.runtime.toLowerCase().replace(/^0x/, "");
  if (a.length !== b.length || a.length === 0) return false;
  let at = 0;
  for (const [start, length] of template.immutables) {
    if (a.slice(at * 2, start * 2) !== b.slice(at * 2, start * 2)) return false;
    at = start + length;
  }
  return a.slice(at * 2) === b.slice(at * 2);
}

export const tokenCreatedTopic = keccak256(stringToHex("TokenCreated(address,address,bytes32,uint256,uint256,bool)"));

export interface TokenCreatedLog {
  token: `0x${string}`;
  creator: `0x${string}`;
  kind: TokenKind;
  chainId: bigint;
  feePaid: bigint;
  passUsed: boolean;
}

/** Decodes one log as TokenCreated (both factories share the event); null for anything else. */
export function decodeTokenCreated(log: { topics: readonly string[]; data: string }): TokenCreatedLog | null {
  if (log.topics[0]?.toLowerCase() !== tokenCreatedTopic) return null;
  try {
    const { args } = decodeEventLog({
      abi: standardFactoryAbi,
      eventName: "TokenCreated",
      topics: log.topics as [Hex, ...Hex[]],
      data: log.data as Hex,
    });
    const kind = kindOfTemplate(args.template);
    if (!kind) return null;
    return {
      token: getAddress(args.token),
      creator: getAddress(args.creator),
      kind,
      chainId: args.chainId,
      feePaid: args.feePaid,
      passUsed: args.passUsed,
    };
  } catch {
    return null;
  }
}

/** The pool code hash of Uniswap v2 and its direct forks (QuickSwap v2 uses the same pool code). */
const UNISWAP_V2_PAIR_HASH: Hex = "0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f";

/** Uniswap v2-style exchanges where a new token usually gets its first pool, with the chain's wrapped coin. */
export const V2_POOLS: Partial<
  Record<
    TcChainKey,
    { exchange: string; factory: `0x${string}`; initCodeHash: Hex; wrapped: `0x${string}`; wrappedSymbol: string }
  >
> = {
  bsc: {
    exchange: "PancakeSwap v2",
    factory: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
    initCodeHash: "0x00fb7f630766e6a796048ea87d01acd3068e8ff67d078148a3fa3f4a84f69bd5",
    wrapped: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    wrappedSymbol: "WBNB",
  },
  ethereum: {
    exchange: "Uniswap v2",
    factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
    initCodeHash: "0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f",
    wrapped: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    wrappedSymbol: "WETH",
  },
  // Test networks (checked 2026-12-05: computed pair addresses match the factories' getPair on-chain).
  "bsc-testnet": {
    exchange: "PancakeSwap v2",
    factory: "0x6725F303b657a9451d8BA641348b6761A6CC7a17",
    initCodeHash: "0xd0d4c4cd0848c93cb4fd1f498d7013ee6bfb25783ea21593d5834f5d250ece66",
    wrapped: "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd",
    wrappedSymbol: "WBNB",
  },
  sepolia: {
    exchange: "Uniswap v2",
    factory: "0xF62c03E08ada871A0bEb309762E260a7a6a880E6",
    initCodeHash: "0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f",
    wrapped: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
    wrappedSymbol: "WETH",
  },
  // TC-2 (checked 2026-12-06): factory addresses from Uniswap's v2 deployments page and QuickSwap's docs; the computed
  // WETH/USDC (WPOL/USDC) pool addresses match each factory's getPair on-chain.
  base: {
    exchange: "Uniswap v2",
    factory: "0x8909Dc15e40173Ff4699343b6eB8132c65e18eC6",
    initCodeHash: UNISWAP_V2_PAIR_HASH,
    wrapped: "0x4200000000000000000000000000000000000006",
    wrappedSymbol: "WETH",
  },
  arbitrum: {
    exchange: "Uniswap v2",
    factory: "0xf1D7CC64Fb4452F05c498126312eBE29f30Fbcf9",
    initCodeHash: UNISWAP_V2_PAIR_HASH,
    wrapped: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    wrappedSymbol: "WETH",
  },
  polygon: {
    exchange: "QuickSwap v2",
    factory: "0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32",
    initCodeHash: UNISWAP_V2_PAIR_HASH,
    wrapped: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    wrappedSymbol: "WPOL",
  },
};

/**
 * The v2 pool address of tokenA/tokenB on an exchange (exists or not: it is fixed in advance by CREATE2).
 * `solidly`: Aerodrome-style factories salt with (token0, token1, stable); CRYPY only uses their volatile pools.
 */
export function v2PairAddress(
  exchange: { factory: `0x${string}`; initCodeHash: Hex; solidly?: boolean },
  tokenA: string,
  tokenB: string,
): `0x${string}` {
  const [t0, t1] =
    tokenA.toLowerCase() < tokenB.toLowerCase()
      ? [getAddress(tokenA), getAddress(tokenB)]
      : [getAddress(tokenB), getAddress(tokenA)];
  const salt = exchange.solidly
    ? keccak256(encodePacked(["address", "address", "bool"], [t0, t1, false]))
    : keccak256(encodePacked(["address", "address"], [t0, t1]));
  return getContractAddress({ opcode: "CREATE2", from: exchange.factory, salt, bytecodeHash: exchange.initCodeHash });
}

/** CREATE2 code hash of an EIP-1167 minimal proxy (OpenZeppelin Clones) of `implementation`. */
function cloneCodeHash(implementation: string): Hex {
  const impl = implementation.toLowerCase().replace(/^0x/, "");
  return keccak256(`0x3d602d80600a3d3981f3363d3d373d3d3d363d73${impl}5af43d82803e903d91602b57fd5bf3`);
}

/** The token's pool with the chain's wrapped coin on its main v2 exchange, or null on other chains. */
export function mainPool(
  chain: string,
  token: string,
): { address: `0x${string}`; exchange: string; pairedWith: string } | null {
  const ex = V2_POOLS[chain as TcChainKey];
  if (!ex) return null;
  return { address: v2PairAddress(ex, token, ex.wrapped), exchange: ex.exchange, pairedWith: ex.wrappedSymbol };
}

/**
 * The exchange's own "add liquidity" page for the token and the chain's coin, opened in a new tab (an outside site:
 * the user checks and confirms everything there). Null where no page is known; the result page then explains the steps.
 */
export function addLiquidityUrl(chain: string, token: string): string | null {
  return dexOptions(chain)[0]?.url(token) ?? null;
}

/**
 * Where a new token's first liquidity can go, per network, recommended first (checked 2026-12-06). Each entry opens the
 * exchange's own "add liquidity" page in a new tab; v2 entries with a checked `router` can also add liquidity inside
 * CRYPY (TC-3), where the person's wallet calls that router directly (no CRYPY contract in between).
 *
 * - "v2" exchanges make a normal pool whose LP token can be locked in CRYPY's lock, and whose address is fixed in
 *   advance (CREATE2), so the result page can mark it for a tax token and tick "liquidity added". SushiSwap's factory
 *   and pool code hash were checked on-chain (getPair matches the computed WETH/USDC and WETH/DAI pools) and against
 *   Etherscan's "SushiSwap: SushiV2Factory" label.
 * - "concentrated" (Uniswap v3/v4, PancakeSwap v3) positions are NFTs: they can't be locked in CRYPY's lock, and
 *   tax tokens don't work there (those pools refuse tokens that arrive short of the amount sent, so sells fail).
 * - `prefill: false`: the exchange's page can't be opened with the token chosen; the page asks to paste the address.
 */
export interface DexOption {
  id: string;
  name: string;
  kind: "v2" | "concentrated";
  /** v2 only (CREATE2 pool address). */
  factory?: `0x${string}`;
  initCodeHash?: Hex;
  /** Aerodrome-style pool (salt with "stable"; trading fees leave the pool for a separate fee contract). */
  solidly?: boolean;
  /**
   * The exchange's own v2 router, for "Add liquidity here" (TC-3). Only where it was checked on-chain that the router's
   * factory() and WETH() are this entry's factory and the network's wrapped coin (2026-12-07,
   * tests/unit/add-liquidity.test.ts keeps them in step). Without one, only the exchange's own page is offered.
   */
  router?: `0x${string}`;
  prefill: boolean;
  url: (token: string) => string;
}

/**
 * Whether a tax token can trade on the exchange. v3/v4 pools refuse tokens that arrive short of the amount sent.
 * Aerodrome pools send each trade's fee to a separate fee contract: CRYPY's tax would be taken on that transfer too,
 * leaving the fee contract short of what it owes, so liquidity providers' fee claims could fail.
 */
export function dexTakesTaxTokens(d: DexOption): boolean {
  return d.kind === "v2" && !d.solidly;
}

const uniswapV2Url = (chain: string) => (token: string) =>
  `https://app.uniswap.org/positions/create/v2?chain=${chain}&currencyA=NATIVE&currencyB=${getAddress(token)}`;
const uniswapPositionUrl = (chain: string) => (token: string) =>
  `https://app.uniswap.org/positions/create?chain=${chain}&currencyA=NATIVE&currencyB=${getAddress(token)}`;
/**
 * PancakeSwap's add-liquidity pages. `chain` + `persistChain=1` make the page open on that network even when the
 * wallet is on another one. BSC testnet: pancakeswap.finance didn't load tBNB there (owner's test, 2026-12-07), while
 * PancakeSwap's pancake.xyz page does, with the coin named tBNB.
 */
const pancakeV2Url = (chain: "bsc" | "bscTestnet") => (token: string) =>
  chain === "bscTestnet"
    ? `https://pancake.xyz/v2/add/tBNB/${getAddress(token)}?stablePoolType=classic&chain=bscTestnet&persistChain=1`
    : `https://pancakeswap.finance/v2/add/BNB/${getAddress(token)}?chain=bsc&persistChain=1`;

export const DEXES: Partial<Record<TcChainKey, readonly DexOption[]>> = {
  bsc: [
    {
      id: "pancakeswap-v2",
      name: "PancakeSwap v2",
      kind: "v2",
      ...V2_POOLS.bsc,
      router: "0x10ED43C718714eb63d5aA57B78B54704E256024E",
      prefill: true,
      url: pancakeV2Url("bsc"),
    },
    {
      id: "pancakeswap-v3",
      name: "PancakeSwap v3",
      kind: "concentrated",
      prefill: true,
      url: (token) => `https://pancakeswap.finance/add/BNB/${getAddress(token)}?chain=bsc&persistChain=1`,
    },
  ],
  ethereum: [
    {
      id: "uniswap-v2",
      name: "Uniswap v2",
      kind: "v2",
      ...V2_POOLS.ethereum,
      router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
      prefill: true,
      url: uniswapV2Url("ethereum"),
    },
    {
      id: "sushiswap-v2",
      name: "SushiSwap v2",
      kind: "v2",
      factory: "0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac",
      initCodeHash: "0xe18a34eb0e04b04f7a0ac29a6e80748dca96319b42c54d679cb821dca90c6303",
      router: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F",
      prefill: false,
      url: () => "https://www.sushi.com/ethereum/pool/v2/add",
    },
    {
      id: "uniswap-v3-v4",
      name: "Uniswap v3 / v4",
      kind: "concentrated",
      prefill: true,
      url: uniswapPositionUrl("ethereum"),
    },
  ],
  // TC-2 (checked 2026-12-06): addresses from each exchange's own docs (Uniswap v2 deployments, Camelot, QuickSwap,
  // Aerodrome's contracts repository); each computed WETH/USDC pool matches the factory's getPair/getPool on-chain.
  // Camelot's pool code hash was confirmed the same way. Aerodrome pools are minimal proxies of its Pool contract.
  base: [
    {
      id: "uniswap-v2",
      name: "Uniswap v2",
      kind: "v2",
      ...V2_POOLS.base,
      router: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
      prefill: true,
      url: uniswapV2Url("base"),
    },
    {
      id: "aerodrome",
      name: "Aerodrome",
      kind: "v2",
      factory: "0x420DD381b31aEf6683db6B902084cB0FFECe40Da",
      initCodeHash: cloneCodeHash("0xA4e46b4f701c62e14DF11B48dCe76A7d793CD6d7"),
      solidly: true,
      prefill: false,
      url: () => "https://aerodrome.finance/deposit",
    },
    {
      id: "uniswap-v3-v4",
      name: "Uniswap v3 / v4",
      kind: "concentrated",
      prefill: true,
      url: uniswapPositionUrl("base"),
    },
  ],
  arbitrum: [
    {
      id: "uniswap-v2",
      name: "Uniswap v2",
      kind: "v2",
      ...V2_POOLS.arbitrum,
      router: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
      prefill: true,
      url: uniswapV2Url("arbitrum"),
    },
    {
      id: "camelot-v2",
      name: "Camelot v2",
      kind: "v2",
      factory: "0x6EcCab422D763aC031210895C81787E87B43A652",
      initCodeHash: "0xa856464ae65f7619087bc369daaf7e387dae1e5af69cfa7935850ebf754b04c1",
      prefill: false,
      url: () => "https://app.camelot.exchange/liquidity",
    },
    {
      id: "uniswap-v3-v4",
      name: "Uniswap v3 / v4",
      kind: "concentrated",
      prefill: true,
      url: uniswapPositionUrl("arbitrum"),
    },
  ],
  polygon: [
    {
      id: "quickswap-v2",
      name: "QuickSwap v2",
      kind: "v2",
      ...V2_POOLS.polygon,
      router: "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff",
      prefill: false,
      url: () => "https://dapp.quickswap.exchange/pool/v2",
    },
    {
      id: "uniswap-v2",
      name: "Uniswap v2",
      kind: "v2",
      factory: "0x9e5A52f57b3038F1B8EeE45F28b3C1967e22799C",
      initCodeHash: UNISWAP_V2_PAIR_HASH,
      router: "0xedf6066a2b290C185783862C7F4776A2C8077AD1",
      prefill: true,
      url: uniswapV2Url("polygon"),
    },
  ],
  "bsc-testnet": [
    {
      id: "pancakeswap-v2",
      name: "PancakeSwap v2",
      kind: "v2",
      ...V2_POOLS["bsc-testnet"],
      router: "0xD99D1c33F9fC3444f8101754aBC46c52416550D1",
      prefill: true,
      url: pancakeV2Url("bscTestnet"),
    },
  ],
  sepolia: [
    {
      id: "uniswap-v2",
      name: "Uniswap v2",
      kind: "v2",
      ...V2_POOLS.sepolia,
      router: "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3",
      prefill: true,
      url: uniswapV2Url("sepolia"),
    },
  ],
};

export function dexOptions(chain: string): readonly DexOption[] {
  return DEXES[chain as TcChainKey] ?? [];
}

/** A v2 pool of the token with the chain's wrapped coin (or, from v2PairPools, a stablecoin). */
export interface DexPool {
  dexId: string;
  exchange: string;
  address: `0x${string}`;
  pairedWith: string;
}

/** The token's pool with the chain's wrapped coin on every v2 exchange of the network (main exchange first). */
export function v2Pools(chain: string, token: string): DexPool[] {
  const coin = V2_POOLS[chain as TcChainKey];
  if (!coin) return [];
  return dexOptions(chain).flatMap((d) =>
    d.kind === "v2" && d.factory && d.initCodeHash
      ? [
          {
            dexId: d.id,
            exchange: d.name,
            address: v2PairAddress(
              { factory: d.factory, initCodeHash: d.initCodeHash, solidly: d.solidly },
              token,
              coin.wrapped,
            ),
            pairedWith: coin.wrappedSymbol,
          },
        ]
      : [],
  );
}

/** Stablecoins a new pool can pair with besides the network's coin (the price engine's quote tokens, checked there). */
export const STABLE_PAIR_COINS: Partial<
  Record<TcChainKey, readonly { symbol: string; address: `0x${string}`; decimals: number }[]>
> = {
  bsc: [
    { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
    { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
  ],
  ethereum: [
    { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
  ],
  base: [{ symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 }],
  arbitrum: [
    { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
  ],
  polygon: [
    { symbol: "USDT", address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
    { symbol: "USDC", address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 },
  ],
};

/** Per exchange: whether one of the token's pools there holds liquidity, and which pair it is. */
export interface PoolLiquidity {
  /** true: a pool holds liquidity; false: none does; null: none was seen and at least one couldn't be read. */
  has: boolean | null;
  /** The pool with liquidity: the coin it pairs with (e.g. "WBNB", "USDT"), wrapped coin first; null when none. */
  pairedWith: string | null;
  /** CRYPY's lock holds LP tokens of that pool (read from the lock contract); absent where it wasn't read. */
  locked?: boolean;
}

/**
 * Every pool the token's first liquidity may sit in: on each v2 exchange of the network, its pool with the wrapped coin
 * and with each stablecoin (wrapped coin first). Tax tokens only pair with the wrapped coin (the pool they mark and
 * tax), so `nativeOnly` keeps those. Addresses are fixed in advance by CREATE2 (the pools may not exist yet).
 */
export function v2PairPools(chain: string, token: string, nativeOnly = false): DexPool[] {
  const coin = V2_POOLS[chain as TcChainKey];
  if (!coin) return [];
  const quotes = [
    { address: coin.wrapped, symbol: coin.wrappedSymbol },
    ...(nativeOnly ? [] : (STABLE_PAIR_COINS[chain as TcChainKey] ?? [])),
  ].filter((q) => q.address.toLowerCase() !== token.toLowerCase());
  return dexOptions(chain).flatMap((d) =>
    d.kind === "v2" && d.factory && d.initCodeHash
      ? quotes.map((q) => ({
          dexId: d.id,
          exchange: d.name,
          address: v2PairAddress(
            { factory: d.factory!, initCodeHash: d.initCodeHash!, solidly: d.solidly },
            token,
            q.address,
          ),
          pairedWith: q.symbol,
        }))
      : [],
  );
}

/**
 * The pool the result page works with on an exchange: the one holding liquidity (whatever its pair), else the pool
 * with the wrapped coin. Null when the exchange has no v2 pool.
 */
export function chosenPairPool(
  pools: readonly DexPool[],
  liquidity: Readonly<Record<string, PoolLiquidity>>,
  dexId: string | undefined,
): DexPool | null {
  if (!dexId) return null;
  const pair = liquidity[dexId]?.has === true ? liquidity[dexId]?.pairedWith : null;
  return pools.find((p) => p.dexId === dexId && p.pairedWith === pair) ?? pools.find((p) => p.dexId === dexId) ?? null;
}

/** The exchanges where "Add liquidity here" works on a network (v2 with a checked router), recommended first. */
export function liquidityDexes(chain: string): readonly DexOption[] {
  return dexOptions(chain).filter((d) => d.kind === "v2" && d.router && d.factory && d.initCodeHash);
}
