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
};

/** The v2 pool address of tokenA/tokenB on an exchange (exists or not: it is fixed in advance by CREATE2). */
export function v2PairAddress(
  exchange: { factory: `0x${string}`; initCodeHash: Hex },
  tokenA: string,
  tokenB: string,
): `0x${string}` {
  const [t0, t1] =
    tokenA.toLowerCase() < tokenB.toLowerCase()
      ? [getAddress(tokenA), getAddress(tokenB)]
      : [getAddress(tokenB), getAddress(tokenA)];
  return getContractAddress({
    opcode: "CREATE2",
    from: exchange.factory,
    salt: keccak256(encodePacked(["address", "address"], [t0, t1])),
    bytecodeHash: exchange.initCodeHash,
  });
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
  const address = getAddress(token);
  switch (chain as TcChainKey) {
    case "bsc":
      return `https://pancakeswap.finance/v2/add/BNB/${address}?chain=bsc`;
    case "bsc-testnet":
      return `https://pancakeswap.finance/v2/add/BNB/${address}?chain=bscTestnet`;
    case "ethereum":
      return `https://app.uniswap.org/positions/create/v2?chain=ethereum&currencyA=NATIVE&currencyB=${address}`;
    case "sepolia":
      return `https://app.uniswap.org/positions/create/v2?chain=sepolia&currencyA=NATIVE&currencyB=${address}`;
    default:
      return null;
  }
}
