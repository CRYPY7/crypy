import "server-only";
import { getAddress, parseAbi } from "viem";
import type { ChainConfig } from "@/config/chains";
import { knownContract } from "@/config/known-contracts";
import type { ContactContractFacts } from "@/lib/activity/contact-contracts";
import { sourcifyVerified } from "@/server/security/external";
import { accountTypes } from "./batch";
import { contractAge } from "./contract-age";
import { getEvmClient } from "./providers";
import { dexDeployments } from "./security/dex-registry";

/**
 * Facts about contracts a wallet sent to (F-049 follow-up): which are contracts (one call), which are pools of a
 * known exchange (their `factory()`, one multicall; skipped, as pool code is rarely published per pool), whether the
 * rest are published on Sourcify, and when the unpublished ones were created (CRYPY's own age search). Every outside
 * answer has a time limit; a part that fails is left unknown.
 */
const MAX = 5;
const SOURCE_MS = 6_000;
const AGE_MS = 8_000;
const factoryAbi = parseAbi(["function factory() view returns (address)"]);

const within = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([promise.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

export async function getEvmContactContracts(chain: ChainConfig, addresses: string[]): Promise<ContactContractFacts[]> {
  const wanted = [...new Set(addresses.map((a) => a.toLowerCase()))]
    .filter((a) => /^0x[0-9a-f]{40}$/.test(a) && !knownContract(chain.key, a))
    .slice(0, MAX * 4);
  if (wanted.length === 0) return [];
  const client = getEvmClient(chain);
  const block = await client.getBlockNumber();
  const types = await accountTypes(
    client,
    wanted.map((a) => getAddress(a)),
    block,
  );
  const contracts = wanted.filter((_, i) => types[i] === "contract");
  if (contracts.length === 0) return [];
  const factories = new Set((dexDeployments[chain.key] ?? []).map((d) => d.factory.toLowerCase()));
  const made = await client
    .multicall({
      allowFailure: true,
      contracts: contracts.map((a) => ({ address: getAddress(a), abi: factoryAbi, functionName: "factory" as const })),
    })
    .catch(() => contracts.map(() => ({ status: "failure" as const })));
  const pools = new Set(
    contracts.filter((_, i) => {
      const r = made[i] as { status: string; result?: unknown } | undefined;
      return r?.status === "success" && typeof r.result === "string" && factories.has(r.result.toLowerCase());
    }),
  );
  const rest = contracts.filter((a) => !pools.has(a)).slice(0, MAX);
  return Promise.all(
    rest.map(async (address): Promise<ContactContractFacts> => {
      const source = await within(sourcifyVerified(chain.evmChainId, getAddress(address)), SOURCE_MS, null);
      const verified = source
        ? source.source.status === "verified"
          ? true
          : source.source.status === "not-found"
            ? false
            : null
        : null;
      // The age is read only when the code isn't published (verified code is already a reason for less concern).
      const age = verified === true ? null : await within(contractAge(chain, address), AGE_MS, null);
      return { chain: chain.key, address, verified, createdAt: age?.createdAt ?? null };
    }),
  );
}
