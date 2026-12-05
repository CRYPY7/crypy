import type { ChainKey } from "./chains";

/**
 * Token Creator and Token Lock contracts per network (contracts/token-creator). Browser-safe: the browser checks that
 * the wallet is asked to call exactly these addresses (never one from a server answer), and the server reads events
 * only from them.
 *
 * Every address stays empty until the owner deploys the contracts (README, "Testnet deployment checklist"). With no
 * factory address the Create button stays off on that network; with none anywhere the server does no Token Creator
 * work at all. `fromBlock` is the deployment block, where event reading starts.
 */
export interface TokenCreatorDeployment {
  chain: ChainKey;
  standardFactory: `0x${string}` | "";
  taxFactory: `0x${string}` | "";
  lock: `0x${string}` | "";
  fromBlock: number;
}

export const tokenCreatorDeployments: readonly TokenCreatorDeployment[] = [
  { chain: "bsc", standardFactory: "", taxFactory: "", lock: "", fromBlock: 0 },
  { chain: "ethereum", standardFactory: "", taxFactory: "", lock: "", fromBlock: 0 },
];

export type TokenKind = "standard" | "tax";

/** The template ids the factories emit in TokenCreated (bytes32 of the ASCII name). */
export const TEMPLATE_IDS: Record<TokenKind, string> = { standard: "CRYPY_STANDARD_V1", tax: "CRYPY_TAX_V1" };

/**
 * Owner-approved fees (2026-12-05), in the chain's coin, shown on the landing page. The fee actually charged is always
 * read from the factory on-chain (it may be changed through the 48-hour timelock, never above `max`). Pro pays half.
 */
export const TOKEN_CREATOR_FEES: Partial<Record<ChainKey, { standard: string; tax: string; lock: string }>> = {
  bsc: { standard: "0.1", tax: "0.15", lock: "0.05" },
  ethereum: { standard: "0.03", tax: "0.05", lock: "0.015" },
};

/** Networks shown in the Token Creator (in this order). */
export const TOKEN_CREATOR_CHAINS: readonly ChainKey[] = ["bsc", "ethereum"];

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
  chain: ChainKey;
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

/** Every configured lock contract, for event reading. */
export function configuredLocks(): { chain: ChainKey; address: `0x${string}`; fromBlock: number }[] {
  return tokenCreatorDeployments.flatMap((d) =>
    d.lock === "" ? [] : [{ chain: d.chain, address: d.lock, fromBlock: d.fromBlock }],
  );
}

/**
 * Link to the published audit report of the lock contract. The "Audited contract" badge appears only when this is set:
 * leave it null until a real audit report exists.
 */
export const LOCK_AUDIT_REPORT_URL: string | null = null;
