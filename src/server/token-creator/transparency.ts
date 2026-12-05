import "server-only";
import { TOKEN_CREATOR_AUDITS, deploymentFor } from "@/config/token-creator";
import { memoCache } from "@/server/memo";
import { tcChain, tcChainKeys } from "./networks";
import { sourcifyStatus } from "./verify";

/**
 * Facts for the "Security and transparency" section of the Token Creator and Token Lock pages: the deployed contract
 * addresses on the networks in use, each checked on Sourcify (a free public service; kept 6 hours, so a few requests
 * a day). A check that fails shows no tick: the page never claims "verified" without Sourcify's answer.
 */
export type ContractRole = "standard" | "tax" | "lock" | "timelock";

export interface ContractCell {
  address: `0x${string}`;
  explorer: string;
  sourcify: string;
  verified: boolean;
}

export interface TransparencyFacts {
  /** Networks in use that have the contracts deployed, in page order. */
  chains: { key: string; testnet: boolean }[];
  rows: { role: ContractRole; cells: Record<string, ContractCell | null> }[];
  /** Sourcify page of the first verified factory, for the "Source code verified" badge. */
  sourcifyLink: string | null;
  audits: typeof TOKEN_CREATOR_AUDITS;
}

const memo = memoCache<boolean>(64);

function verifiedOnSourcify(chainId: number, address: string): Promise<boolean> {
  return memo
    .remember(
      `${chainId}|${address.toLowerCase()}`,
      async (life) => {
        try {
          return (await sourcifyStatus(chainId, address)) === "verified";
        } catch {
          // Sourcify unreachable: show no tick for now and ask again soon.
          life.set({ revalidate: 300 });
          return false;
        }
      },
      6 * 3_600_000,
    )
    .catch(() => false);
}

const sourcifyPage = (chainId: number, address: string) => `https://repo.sourcify.dev/${chainId}/${address}`;

export async function transparencyFacts(roles: readonly ContractRole[]): Promise<TransparencyFacts> {
  const chains = tcChainKeys()
    .map((key) => ({ key, chain: tcChain(key)!, deployment: deploymentFor(key) }))
    .filter(({ deployment }) => deployment && roles.some((role) => deploymentAddress(deployment, role) !== ""));

  const rows = await Promise.all(
    roles.map(async (role) => {
      const cells: Record<string, ContractCell | null> = {};
      await Promise.all(
        chains.map(async ({ key, chain, deployment }) => {
          const address = deploymentAddress(deployment!, role);
          if (address === "") {
            cells[key] = null;
            return;
          }
          cells[key] = {
            address,
            explorer: `${chain.explorer.url}/address/${address}`,
            sourcify: sourcifyPage(chain.evmChainId, address),
            verified: await verifiedOnSourcify(chain.evmChainId, address),
          };
        }),
      );
      return { role, cells };
    }),
  );

  let sourcifyLink: string | null = null;
  for (const row of rows)
    for (const { key } of chains) {
      const cell = row.cells[key];
      if (!sourcifyLink && cell?.verified && row.role !== "timelock") sourcifyLink = cell.sourcify;
    }

  return {
    chains: chains.map(({ key, chain }) => ({ key, testnet: chain.testnet })),
    rows,
    sourcifyLink,
    audits: TOKEN_CREATOR_AUDITS,
  };
}

function deploymentAddress(d: NonNullable<ReturnType<typeof deploymentFor>>, role: ContractRole): `0x${string}` | "" {
  return role === "standard"
    ? d.standardFactory
    : role === "tax"
      ? d.taxFactory
      : role === "lock"
        ? d.lock
        : d.timelock;
}
