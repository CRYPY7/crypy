/**
 * Protocol registry (F-034): which app a contract belongs to, per network, so a transaction can be named
 * ("Swapped … on Uniswap v3", "Supplied … to Aave v3"). Kept in our own code (no label API).
 *
 * Every address below was checked on its network on 2026-12-04: it has code, and where the contract can say what it
 * is, it did (Aave pools answer `ADDRESSES_PROVIDER()`, Compound v3 markets `baseToken()`, Venus markets
 * `underlying()` and come from the Comptroller's own `getAllMarkets()`, Stargate pools `token()`, Seaport `name()`).
 * Names come from the protocols' own documentation and Sourcify's verified source names. A contract that isn't
 * listed is never named: the page says "unknown" instead. A name is a label, never a safety verdict.
 *
 * Exchanges and aggregators already listed in `known-contracts.ts` are named from there (one list per fact).
 */
import { knownContract } from "./known-contracts";

export type ProtocolCategory = "dex" | "aggregator" | "bridge" | "lending" | "nft-market" | "batch";

export interface ProtocolContract {
  /** App name shown to people ("Aave v3", "Uniswap v3"). */
  protocol: string;
  /** This contract's own name ("Aave v3 Pool"). */
  name: string;
  category: ProtocolCategory;
  /** Lending markets: how their actions are read. */
  lending?: "aave-v3" | "aave-v3-gateway" | "compound-v3" | "venus";
  /** Compound v3 base token / Venus market's underlying token (lower case; "native" for the coin). */
  underlying?: string;
  /** Seaport: its OrderFulfilled events are read. */
  seaport?: boolean;
  /** Safe MultiSend: delegate calls into it are the normal way a Safe runs a batch. */
  multisend?: boolean;
  /** Bridges with one destination network (a rollup's own bridge on Ethereum). */
  destination?: string;
  /** Bridges whose own deposit event names the destination and recipient (read by `tx-logs.ts`). */
  bridgeEvents?: "op-stack" | "across";
}

const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
const AAVE_POOL_SHARED = "0x794a61358d6845594f94dc1db02a252b5b4814ad";
const SEAPORT_16 = "0x0000000000000068f116a894984e2db1123eb395";

const multicall3: ProtocolContract = { protocol: "Multicall3", name: "Multicall3", category: "batch" };
const aavePool: ProtocolContract = {
  protocol: "Aave v3",
  name: "Aave v3 Pool",
  category: "lending",
  lending: "aave-v3",
};
const across: ProtocolContract = {
  protocol: "Across",
  name: "Across SpokePool",
  category: "bridge",
  bridgeEvents: "across",
};
const seaport = (version: string): ProtocolContract => ({
  protocol: "OpenSea (Seaport)",
  name: `Seaport ${version}`,
  category: "nft-market",
  seaport: true,
});
const comet = (base: string, underlying: string): ProtocolContract => ({
  protocol: "Compound v3",
  name: `Compound v3 ${base} market`,
  category: "lending",
  lending: "compound-v3",
  underlying,
});
const venus = (symbol: string, underlying: string): ProtocolContract => ({
  protocol: "Venus",
  name: `Venus ${symbol} market`,
  category: "lending",
  lending: "venus",
  underlying,
});
const stargate = (asset: string): ProtocolContract => ({
  protocol: "Stargate",
  name: `Stargate ${asset} pool`,
  category: "bridge",
});
const paraswap = (version: string): ProtocolContract => ({
  protocol: "ParaSwap",
  name: `ParaSwap Augustus ${version}`,
  category: "aggregator",
});
const multisend = (name: string): ProtocolContract => ({
  protocol: "Safe",
  name,
  category: "batch",
  multisend: true,
});

const byChain: Record<string, Record<string, ProtocolContract>> = {
  ethereum: {
    [MULTICALL3]: multicall3,
    "0x00000000000000adc04c56bf30ac9d3c0aaf14dc": seaport("1.5"),
    [SEAPORT_16]: seaport("1.6"),
    "0x000000000000ad05ccc4f10045630fb830b95127": { protocol: "Blur", name: "Blur Exchange", category: "nft-market" },
    "0xb2ecfe4e4d61f8790bbb9de2d1259b9e2410cea5": {
      protocol: "Blur",
      name: "Blur Exchange v2",
      category: "nft-market",
    },
    "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2": aavePool,
    "0xd01607c3c5ecaba394d8be377a08590149325722": {
      protocol: "Aave v3",
      name: "Aave v3 ETH gateway",
      category: "lending",
      lending: "aave-v3-gateway",
    },
    "0xc3d688b66703497daa19211eedff47f25384cdc3": comet("USDC", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"),
    "0xa17581a9e3356d9a858b789d68b4d866e593ae94": comet("WETH", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"),
    "0x3afdc9bca9213a35503b077a6072f3d0d5ab0840": comet("USDT", "0xdac17f958d2ee523a2206206994597c13d831ec7"),
    "0x5c7bcd6e7de5423a257d81b442095a1a6ced35c5": across,
    "0x8731d54e9d02c286767d56ac03e8037c07e01e98": { protocol: "Stargate", name: "Stargate Router", category: "bridge" },
    "0x77b2043768d28e9c9ab44e1abfc95944bce57931": stargate("ETH"),
    "0xc026395860db2d07ee33e05fe50ed7bd583189c7": stargate("USDC"),
    "0x933597a323eb81cae705c5bc29985172fd5a3973": stargate("USDT"),
    "0x72ce9c846789fdb6fc1f34ac4ad25dd9ef7031ef": {
      protocol: "Arbitrum bridge",
      name: "Arbitrum L1 Gateway Router",
      category: "bridge",
      destination: "arbitrum",
    },
    "0x4dbd4fc535ac27206064b68ffcf827b0a60bab3f": {
      protocol: "Arbitrum bridge",
      name: "Arbitrum Inbox",
      category: "bridge",
      destination: "arbitrum",
    },
    "0x99c9fc46f92e8a1c0dec1b1747d010903e884be1": {
      protocol: "Optimism bridge",
      name: "Optimism L1 Standard Bridge",
      category: "bridge",
      destination: "optimism",
      bridgeEvents: "op-stack",
    },
    "0x3154cf16ccdb4c6d922629664174b904d80f2c35": {
      protocol: "Base bridge",
      name: "Base L1 Standard Bridge",
      category: "bridge",
      destination: "base",
      bridgeEvents: "op-stack",
    },
    "0xa0c68c638235ee32657e8f720a23cec1bfc77c77": {
      protocol: "Polygon bridge",
      name: "Polygon RootChainManager",
      category: "bridge",
      destination: "polygon",
    },
    "0xd19d4b5d358258f05d7b411e21a1460d11b0876f": {
      protocol: "Linea bridge",
      name: "Linea Rollup",
      category: "bridge",
      destination: "linea",
    },
    "0xdef171fe48cf0115b1d80b88dc8eab59176fee57": paraswap("v5"),
    "0x6a000f20005980200259b80c5102003040001068": paraswap("v6.2"),
    "0x40a2accbd92bca938b02010e17a5b8929b49130d": multisend("Safe MultiSendCallOnly 1.3.0"),
    "0xa238cbeb142c10ef7ad8442c6d1f9e89e07e7761": multisend("Safe MultiSend 1.3.0"),
    "0x9641d764fc13c8b624c04430c7356c1c7c8102e2": multisend("Safe MultiSendCallOnly 1.4.1"),
    "0x38869bf66a61cf6bdb996a6ae40d5853fd43b526": multisend("Safe MultiSend 1.4.1"),
  },
  bsc: {
    [MULTICALL3]: multicall3,
    "0x6807dc923806fe8fd134338eabca509979a7e0cb": aavePool,
    "0xa07c5b74c9b40447a954e1466938b865b6bbea36": venus("BNB", "native"),
    "0xfd5840cd36d94d7229439859c0112a4185bc0255": venus("USDT", "0x55d398326f99059ff775485246999027b3197955"),
    "0xeca88125a5adbe82614ffc12d0db554e2e2867c8": venus("USDC", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"),
    "0x95c78222b3d6e262426483d42cfa53685a67ab9d": venus("BUSD", "0xe9e7cea3dedca5984780bafc599bd69add087d56"),
    "0x882c173bc7ff3b7786ca16dfed3dfffb9ee7847b": venus("BTC", "0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c"),
    "0xf508fcd89b8bd15579dc79a6827cb4686a3592c8": venus("ETH", "0x2170ed0880ac9a755fd29b2688956bd959f933f8"),
    "0x86ac3974e2bd0d60825230fa6f355ff11409df5c": venus("CAKE", "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82"),
    "0x151b1e2635a717bcdc836ecd6fbb62b674fe3e1d": venus("XVS", "0xcf6bb5389c92bdda8a3747ddb454cb7a64626c63"),
    "0xc4ef4229fec74ccfe17b2bdef7715fac740ba0ba": venus("FDUSD", "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409"),
    "0x138eb30f73bc423c6455c53df6d89cb01d9ebc63": stargate("USDT"),
    "0x962bd449e630b0d928f308ce63f1a21f02576057": stargate("USDC"),
    "0xdef171fe48cf0115b1d80b88dc8eab59176fee57": paraswap("v5"),
    "0x6a000f20005980200259b80c5102003040001068": paraswap("v6.2"),
    "0x40a2accbd92bca938b02010e17a5b8929b49130d": multisend("Safe MultiSendCallOnly 1.3.0"),
    "0x9641d764fc13c8b624c04430c7356c1c7c8102e2": multisend("Safe MultiSendCallOnly 1.4.1"),
  },
  base: {
    [MULTICALL3]: multicall3,
    [SEAPORT_16]: seaport("1.6"),
    "0xa238dd80c259a72e81d7e4664a9801593f98d1c5": aavePool,
    "0xb125e6687d4313864e53df431d5425969c15eb2f": comet("USDC", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"),
    "0x09aea4b2242abc8bb4bb78d537a67a245a7bec64": across,
    "0xdc181bd607330aeebef6ea62e03e5e1fb4b6f7c7": stargate("ETH"),
  },
  arbitrum: {
    [MULTICALL3]: multicall3,
    [AAVE_POOL_SHARED]: aavePool,
    "0x9c4ec768c28520b50860ea7a15bd7213a9ff58bf": comet("USDC", "0xaf88d065e77c8cc2239327c5edb3a432268e5831"),
    "0xe35e9842fceaca96570b734083f4a58e8f7c5f2a": across,
    "0xa45b5130f36cdca45667738e2a258ab09f4a5f7f": stargate("ETH"),
  },
  polygon: {
    [MULTICALL3]: multicall3,
    [AAVE_POOL_SHARED]: aavePool,
    "0xf25212e676d1f7f89cd72ffee66158f541246445": comet("USDC.e", "0x2791bca1f2de4661ed88a30c99a7a9449aa84174"),
    "0x9295ee1d8c5b022be115a2ad3c30c72e34e7f096": across,
  },
  optimism: {
    [MULTICALL3]: multicall3,
    [AAVE_POOL_SHARED]: aavePool,
    "0x6f26bf09b1c792e3228e5467807a900a503c0281": across,
  },
  avalanche: { [MULTICALL3]: multicall3, [AAVE_POOL_SHARED]: aavePool },
  linea: {
    [MULTICALL3]: multicall3,
    "0xc47b8c00b0f69a36fa203ffeac0334874574a8ac": aavePool,
    "0x7e63a5f1a8f0b4d0934b2f2327daed3f6bb2ee75": across,
  },
};

/** App name for an exchange listed in known-contracts ("Uniswap V3 Router" → "Uniswap v3"). */
const exchangeNames: [RegExp, string][] = [
  [/^Uniswap V2 /, "Uniswap v2"],
  // SwapRouter (v1) only uses v3 pools; Router 2 and the Universal Routers can use several versions.
  [/^Uniswap V3 Router$/, "Uniswap v3"],
  [/^Uniswap /, "Uniswap"],
  [/^PancakeSwap Router v2$/, "PancakeSwap v2"],
  [/^PancakeSwap /, "PancakeSwap"],
  [/^1inch /, "1inch"],
  [/^0x /, "0x"],
  [/^KyberSwap /, "KyberSwap"],
  [/^LFJ /, "LFJ"],
];

function exchangeName(name: string): string {
  for (const [pattern, protocol] of exchangeNames) if (pattern.test(name)) return protocol;
  return name.replace(/\s+(?:Aggregation\s+)?Router.*$/, "");
}

/** The app a contract belongs to on this network, or null when CRYPY doesn't list it. */
export function protocolContract(chain: string, address: string | null | undefined): ProtocolContract | null {
  if (!address) return null;
  const key = address.toLowerCase();
  const listed = byChain[chain]?.[key];
  if (listed) return listed;
  const known = knownContract(chain, key);
  if (known && (known.kind === "router" || known.kind === "aggregator"))
    return {
      protocol: exchangeName(known.name),
      name: known.name,
      category: known.kind === "router" ? "dex" : "aggregator",
    };
  return null;
}

/** For tests: every address listed in this file per network. */
export function protocolContractsFor(chain: string): string[] {
  return Object.keys(byChain[chain] ?? {});
}
