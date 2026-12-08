import { type ChainKey, getChainByEvmId } from "./chains";
import { TREASURY_ADDRESS } from "./payments";

/**
 * Token Creator and Token Lock contracts per network (contracts/token-creator). Browser-safe: the browser checks that
 * the wallet is asked to call exactly these addresses (never one from a server answer), and the server reads events
 * only from them.
 *
 * Every address stays empty until the owner deploys the contracts (README, "Testnet deployment checklist"). With no
 * factory address the Create button stays off on that network; with none anywhere the server does no Token Creator
 * work at all. `fromBlock` is the deployment block, where event reading starts.
 */
/**
 * Test networks the Token Creator and Token Lock can also use, for trial runs. They exist ONLY here: never in the
 * site-wide chain list (config/chains.ts), so no other tool, price, portfolio or search ever sees them. The server
 * offers them only when TOKEN_CREATOR_TESTNETS=on (server/token-creator/networks.ts); off by default.
 */
export type TestnetKey = "bsc-testnet" | "sepolia" | "base-sepolia" | "arbitrum-sepolia" | "polygon-amoy";
/** A network the Token Creator can know: a site chain or one of its test networks. */
export type TcChainKey = ChainKey | TestnetKey;

export interface TestnetConfig {
  key: TestnetKey;
  evmChainId: number;
  /** The network's own name (also what the wallet is asked to add). */
  name: string;
  /** The mainnet whose coin and DEX this test network imitates (for wording only). */
  mainnet: ChainKey;
  nativeSymbol: string;
  nativeDecimals: number;
  explorer: { name: string; url: string };
  publicRpcUrls: readonly string[];
  /**
   * Where to get free test coins, most official first (checked 2026-12-06). Only the network's own faucet or a
   * long-established infrastructure company; the pages open them in a new tab and say it's an outside site.
   * `needs` names a condition the faucet sets, so the page can say it up front.
   */
  faucets: readonly TestnetFaucet[];
}

export interface TestnetFaucet {
  name: string;
  url: string;
  needs?: "mainnet-balance";
}

export const TOKEN_CREATOR_TESTNETS: readonly TestnetConfig[] = [
  {
    key: "bsc-testnet",
    evmChainId: 97,
    name: "BNB Chain Testnet",
    mainnet: "bsc",
    nativeSymbol: "tBNB",
    nativeDecimals: 18,
    explorer: { name: "BscScan Testnet", url: "https://testnet.bscscan.com" },
    publicRpcUrls: [
      "https://bsc-testnet-rpc.publicnode.com",
      "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
      "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
    ],
    faucets: [
      // BNB Chain's own faucet (asks for a small BNB balance on BNB Chain itself), then the one its docs list first.
      { name: "BNB Chain", url: "https://www.bnbchain.org/en/testnet-faucet", needs: "mainnet-balance" },
      { name: "QuickNode", url: "https://faucet.quicknode.com/binance-smart-chain/bnb-testnet" },
    ],
  },
  {
    key: "sepolia",
    evmChainId: 11155111,
    name: "Sepolia",
    mainnet: "ethereum",
    // The name wallets use for Sepolia's coin (MetaMask), so test coins are never mistaken for real ETH.
    nativeSymbol: "SepoliaETH",
    nativeDecimals: 18,
    explorer: { name: "Etherscan Sepolia", url: "https://sepolia.etherscan.io" },
    publicRpcUrls: [
      "https://ethereum-sepolia-rpc.publicnode.com",
      "https://sepolia.gateway.tenderly.co",
      "https://1rpc.io/sepolia",
    ],
    faucets: [
      { name: "Google Cloud", url: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia" },
      { name: "Alchemy", url: "https://www.alchemy.com/faucets/ethereum-sepolia" },
    ],
  },
  // TC-2 test networks (added 2026-12-06). Shown only once the owner has deployed CRYPY's contracts there
  // (`tcChainVisible`). None of them has an official Uniswap v2-style exchange listed in the exchanges' own docs, so
  // their trials cover creating and locking tokens; adding liquidity is tried on BNB Chain Testnet or Sepolia.
  {
    key: "base-sepolia",
    evmChainId: 84532,
    name: "Base Sepolia",
    mainnet: "base",
    nativeSymbol: "SepoliaETH",
    nativeDecimals: 18,
    explorer: { name: "BaseScan Sepolia", url: "https://sepolia.basescan.org" },
    publicRpcUrls: ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"],
    faucets: [
      { name: "Coinbase", url: "https://portal.cdp.coinbase.com/products/faucet" },
      { name: "Alchemy", url: "https://www.alchemy.com/faucets/base-sepolia" },
      { name: "QuickNode", url: "https://faucet.quicknode.com/base/sepolia" },
    ],
  },
  {
    key: "arbitrum-sepolia",
    evmChainId: 421614,
    name: "Arbitrum Sepolia",
    mainnet: "arbitrum",
    nativeSymbol: "SepoliaETH",
    nativeDecimals: 18,
    explorer: { name: "Arbiscan Sepolia", url: "https://sepolia.arbiscan.io" },
    publicRpcUrls: ["https://arbitrum-sepolia-rpc.publicnode.com", "https://sepolia-rollup.arbitrum.io/rpc"],
    faucets: [
      { name: "Alchemy", url: "https://www.alchemy.com/faucets/arbitrum-sepolia" },
      { name: "QuickNode", url: "https://faucet.quicknode.com/arbitrum/sepolia" },
    ],
  },
  {
    key: "polygon-amoy",
    evmChainId: 80002,
    name: "Polygon Amoy",
    mainnet: "polygon",
    nativeSymbol: "POL",
    nativeDecimals: 18,
    explorer: { name: "PolygonScan Amoy", url: "https://amoy.polygonscan.com" },
    publicRpcUrls: ["https://polygon-amoy-bor-rpc.publicnode.com", "https://rpc-amoy.polygon.technology"],
    faucets: [
      { name: "Polygon", url: "https://faucet.polygon.technology/" },
      { name: "Alchemy", url: "https://www.alchemy.com/faucets/polygon-amoy" },
    ],
  },
];

export function testnetConfig(key: string): TestnetConfig | undefined {
  return TOKEN_CREATOR_TESTNETS.find((t) => t.key === key);
}

/**
 * The Token Creator network of a wallet chain id (browser checks): a test network, else a live site chain. Whether a
 * test network may be used at all is the server's decision; the browser only refuses ids it doesn't know.
 */
export function tcKeyByEvmId(chainId: number): TcChainKey | undefined {
  return TOKEN_CREATOR_TESTNETS.find((t) => t.evmChainId === chainId)?.key ?? getChainByEvmId(chainId)?.key;
}

/**
 * The owner's choice for the mainnet deploy (2026-12-07): one plain wallet, the same one that receives Pro payments
 * (`TREASURY_ADDRESS`), is the fee treasury, the guardian, and the timelock's only proposer and executor. The deploy
 * script accepts a plain wallet only with ALLOW_EOA_TREASURY=1 (contracts/token-creator/MAINNET-LAUNCH.md). All three roles
 * can move to a Safe later, each through the 48-hour timelock. Checked 2026-12-07: EIP-55
 * checksum valid, no contract code on BNB Chain or Ethereum.
 */
export const TOKEN_CREATOR_MAINNET_CONTROLLER: `0x${string}` = TREASURY_ADDRESS;

export interface TokenCreatorDeployment {
  chain: TcChainKey;
  standardFactory: `0x${string}` | "";
  taxFactory: `0x${string}` | "";
  lock: `0x${string}` | "";
  /** The 48-hour TimelockController that owns the factories and the lock (shown on the pages for transparency). */
  timelock: `0x${string}` | "";
  fromBlock: number;
}

export const tokenCreatorDeployments: readonly TokenCreatorDeployment[] = [
  // BNB Chain mainnet: deployed 2026-12-08 by the owner from a single-use deployer (blocks 138201342–138201343;
  // PROGRESS.md, "BNB Chain launch"). Sourcify: exact match for all four.
  {
    chain: "bsc",
    standardFactory: "0x572E609937E70731c06cc4ede4156F8070E9D319",
    taxFactory: "0xFFc8f5E02A4C274833aB2834E4156aDafbC45e70",
    lock: "0x670d2DbA8232A461726D28dF2d392CEb619ebBfB",
    timelock: "0x16224b53163832e2c0e200FaC78d6CbaC5CC39A2",
    fromBlock: 138201342,
  },
  { chain: "ethereum", standardFactory: "", taxFactory: "", lock: "", timelock: "", fromBlock: 0 },
  // Test networks (deployed 2026-12-05 by the owner; contracts/token-creator/README.md, "Testnet deployments").
  {
    chain: "bsc-testnet",
    standardFactory: "0x641fAE188fAA69F0Ab396F75ed15ee65A551C78F",
    taxFactory: "0x87675B087b30171042A7259D766578b0f6674241",
    lock: "0x86609dE460cF494Edc5728d14141E89F4Ddb29c9",
    timelock: "0x725034baD3a164A731BDe252a6344eE56fe104f1",
    fromBlock: 146766275,
  },
  {
    chain: "sepolia",
    standardFactory: "0x641fAE188fAA69F0Ab396F75ed15ee65A551C78F",
    taxFactory: "0x87675B087b30171042A7259D766578b0f6674241",
    lock: "0x86609dE460cF494Edc5728d14141E89F4Ddb29c9",
    timelock: "0x725034baD3a164A731BDe252a6344eE56fe104f1",
    fromBlock: 12278011,
  },
  // TC-2 (prepared 2026-12-06): empty until the owner deploys there. A network without a factory is not shown.
  { chain: "base", standardFactory: "", taxFactory: "", lock: "", timelock: "", fromBlock: 0 },
  { chain: "arbitrum", standardFactory: "", taxFactory: "", lock: "", timelock: "", fromBlock: 0 },
  { chain: "base-sepolia", standardFactory: "", taxFactory: "", lock: "", timelock: "", fromBlock: 0 },
  { chain: "arbitrum-sepolia", standardFactory: "", taxFactory: "", lock: "", timelock: "", fromBlock: 0 },
];

export type TokenKind = "standard" | "tax";

/** The template ids the factories emit in TokenCreated (bytes32 of the ASCII name). */
export const TEMPLATE_IDS: Record<TokenKind, string> = { standard: "CRYPY_STANDARD_V1", tax: "CRYPY_TAX_V1" };

/**
 * Owner-approved fees (2026-12-05), in the chain's coin, shown on the landing page. The fee actually charged is always
 * read from the factory on-chain (it may be changed through the 48-hour timelock, never above `max`). Pro pays half.
 */
export const TOKEN_CREATOR_FEES: Partial<Record<TcChainKey, { standard: string; tax: string; lock: string }>> = {
  bsc: { standard: "0.1", tax: "0.15", lock: "0.05" },
  ethereum: { standard: "0.03", tax: "0.05", lock: "0.015" },
  // The test contracts were deployed with the real fees (paid in test coins).
  "bsc-testnet": { standard: "0.1", tax: "0.15", lock: "0.05" },
  sepolia: { standard: "0.03", tax: "0.05", lock: "0.015" },
  // TC-2: PROPOSED (2026-12-06), owner to confirm; the same as Ethereum, paid in ETH. Polygon is not possible with
  // the current contracts (every fee is capped at 1 coin; 1 POL is about $0.06), so it has no entry.
  base: { standard: "0.03", tax: "0.05", lock: "0.015" },
  arbitrum: { standard: "0.03", tax: "0.05", lock: "0.015" },
  "base-sepolia": { standard: "0.03", tax: "0.05", lock: "0.015" },
  "arbitrum-sepolia": { standard: "0.03", tax: "0.05", lock: "0.015" },
};

/** Networks shown in the Token Creator (in this order). */
export const TOKEN_CREATOR_CHAINS: readonly ChainKey[] = ["bsc", "ethereum"];

/**
 * TC-2 main networks (prepared 2026-12-06). Unlike the two above, each appears only once its factory address is in
 * `tokenCreatorDeployments` (the owner deploys there first), so the site never offers a network it can't use.
 */
export const TOKEN_CREATOR_MORE_CHAINS: readonly ChainKey[] = ["base", "arbitrum"];

/** The first two networks are always listed; every other network only once CRYPY's contracts are deployed there. */
export function tcChainVisible(key: string): boolean {
  if ((TOKEN_CREATOR_CHAINS as readonly string[]).includes(key)) return true;
  const d = tokenCreatorDeployments.find((x) => x.chain === key);
  return !!d && (d.standardFactory !== "" || d.lock !== "");
}

export function deploymentFor(chain: string): TokenCreatorDeployment | undefined {
  return tokenCreatorDeployments.find((d) => d.chain === chain);
}

/** The factory for a kind of token on a chain, or null when it isn't deployed (yet). */
export function factoryFor(chain: string, kind: TokenKind): `0x${string}` | null {
  const d = deploymentFor(chain);
  const address = d ? (kind === "standard" ? d.standardFactory : d.taxFactory) : "";
  return address === "" ? null : address;
}

/** Every configured factory, for event reading. */
export function configuredFactories(): {
  chain: TcChainKey;
  kind: TokenKind;
  address: `0x${string}`;
  fromBlock: number;
}[] {
  return tokenCreatorDeployments.flatMap((d) =>
    (["standard", "tax"] as const).flatMap((kind) => {
      const address = kind === "standard" ? d.standardFactory : d.taxFactory;
      return address === "" ? [] : [{ chain: d.chain, kind, address, fromBlock: d.fromBlock }];
    }),
  );
}

/** The Token and LP Lock contract on a chain, or null when it isn't deployed (yet). */
export function lockFor(chain: string): `0x${string}` | null {
  const address = deploymentFor(chain)?.lock ?? "";
  return address === "" ? null : address;
}

/**
 * Whether a chain has the contract a tool needs: a token factory for the Token Creator ("factory") or the lock contract
 * for Token Lock ("lock"). Fee tables and structured-data offers use it, so a network shows as payable only once it is.
 */
export function tcContractDeployed(
  chain: string,
  contract: "factory" | "lock",
  deployments: readonly TokenCreatorDeployment[] = tokenCreatorDeployments,
): boolean {
  const d = deployments.find((x) => x.chain === chain);
  if (!d) return false;
  return contract === "lock" ? d.lock !== "" : d.standardFactory !== "" || d.taxFactory !== "";
}

/**
 * The status of the Token Creator / Add Liquidity ("factory") and Token Lock ("lock") in the tool list: "live" once a
 * main network has the contract in `tokenCreatorDeployments`, "testnet" while only test networks have it, else "soon".
 * So opening the main networks tonight is this file only: add the addresses, nothing else changes.
 */
export function tcToolStatus(
  contract: "factory" | "lock",
  deployments: readonly TokenCreatorDeployment[] = tokenCreatorDeployments,
): "live" | "testnet" | "soon" {
  const has = (d: TokenCreatorDeployment) =>
    contract === "lock" ? d.lock !== "" : d.standardFactory !== "" || d.taxFactory !== "";
  const deployed = deployments.filter(has);
  if (deployed.some((d) => !testnetConfig(d.chain))) return "live";
  return deployed.length > 0 ? "testnet" : "soon";
}

/** Every configured lock contract, for event reading. */
export function configuredLocks(): { chain: TcChainKey; address: `0x${string}`; fromBlock: number }[] {
  return tokenCreatorDeployments.flatMap((d) =>
    d.lock === "" ? [] : [{ chain: d.chain, address: d.lock, fromBlock: d.fromBlock }],
  );
}

/**
 * Link to the published audit report of the lock contract. The "Audited contract" badge appears only when this is set:
 * leave it null until a real audit report exists.
 */
export const LOCK_AUDIT_REPORT_URL: string | null = null;

/**
 * Independent audit reports of the Token Creator and Token Lock contracts. The "Independently audited" badge, the word
 * "Audited" and the Audits card appear ONLY when this list has a real report: leave it empty until one exists.
 */
export interface AuditReport {
  firm: string;
  /** ISO date of the report, e.g. "2027-02-14". */
  date: string;
  url: string;
}
export const TOKEN_CREATOR_AUDITS: readonly AuditReport[] = [];

/**
 * Facts shown in "Tested and reviewed" (`forge test` before the BNB Chain deploy, 2026-12-08: 196 tests, the single place this number lives;
 * coverage 100% at the last coverage run, 2026-12-06). The fork tests against the real exchanges (test/fork) are a separate line on the page.
 */
export const CONTRACT_TESTS = { tests: 196, coveragePercent: 100 } as const;
