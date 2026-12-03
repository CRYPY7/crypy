import "server-only";
import { getAddress } from "viem";
import { type ChainConfig } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type ContractAbi, cleanFunctions, mergeFunctions } from "@/lib/contracts/abi";
import { getEvmClient } from "@/server/chains/evm/providers";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { type Life, memoCache } from "@/server/memo";

/**
 * A contract's verified ABI from Sourcify (F-186, F-024): free, open data, matched against the deployed bytecode.
 * Proxies: Sourcify reports the implementation it saw at verification time; the current one is read from the
 * EIP-1967 slot on-chain first, so an upgraded proxy is shown with its current code.
 */
export type AbiLookup =
  | {
      status: "verified";
      abi: ContractAbi;
      /** Exact match: the metadata hash matches too (Sourcify "exact_match"). */
      exact: boolean;
      /** For proxies: where the code runs. `selfVerified` false: only the implementation's source is published. */
      proxy: { implementation: string; name: string; verified: boolean; selfVerified: boolean } | null;
    }
  | { status: "not-verified" };

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 4_000_000;
/** keccak256("eip1967.proxy.implementation") - 1 */
const EIP1967_IMPLEMENTATION = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

interface SourcifyAnswer {
  verified: boolean;
  exact: boolean;
  name: string;
  functions: ReturnType<typeof cleanFunctions>;
  implementations: { address: string; name: string }[];
}

const answers = memoCache<SourcifyAnswer>(500);

function sourcify(chainId: number, address: string): Promise<SourcifyAnswer> {
  return answers.remember(
    `${chainId}|${address.toLowerCase()}`,
    (life) => sourcifyRead(life, chainId, address),
    3_600_000,
  );
}

async function sourcifyRead(life: Life, chainId: number, address: string): Promise<SourcifyAnswer> {
  const none: SourcifyAnswer = { verified: false, exact: false, name: "", functions: [], implementations: [] };
  const response = await limitedFetch(
    `https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=abi,proxyResolution,compilation.name`,
    { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } },
  );
  if (response.status === 404) {
    discardBody(response);
    life.set({ revalidate: 3600 });
    return none;
  }
  if (!response.ok) {
    discardBody(response);
    throw new Error(`Sourcify HTTP ${response.status}`);
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    discardBody(response);
    throw new Error("Sourcify answer too large");
  }
  const json = (await response.json()) as {
    match?: unknown;
    abi?: unknown;
    compilation?: { name?: unknown };
    proxyResolution?: { isProxy?: unknown; implementations?: { address?: unknown; name?: unknown }[] };
  };
  life.set({ revalidate: 86_400 });
  const match = typeof json.match === "string" ? json.match : "";
  if (match !== "match" && match !== "exact_match") return none;
  const implementations =
    json.proxyResolution?.isProxy === true && Array.isArray(json.proxyResolution.implementations)
      ? json.proxyResolution.implementations.flatMap((i) =>
          typeof i?.address === "string" && /^0x[0-9a-fA-F]{40}$/.test(i.address)
            ? [
                {
                  address: getAddress(i.address),
                  name: typeof i.name === "string" ? sanitizeTokenText(i.name, 64) : "",
                },
              ]
            : [],
        )
      : [];
  return {
    verified: true,
    exact: match === "exact_match",
    name: typeof json.compilation?.name === "string" ? sanitizeTokenText(json.compilation.name, 64) : "",
    functions: cleanFunctions(json.abi),
    implementations,
  };
}

/** The implementation an EIP-1967 proxy points to right now, or null (not that kind of proxy, or unreadable). */
async function currentImplementation(chain: ChainConfig, address: string): Promise<string | null> {
  try {
    const word = await getEvmClient(chain).getStorageAt({
      address: getAddress(address),
      slot: EIP1967_IMPLEMENTATION,
    });
    if (!word || /^0x0*$/.test(word)) return null;
    return getAddress(`0x${word.slice(-40)}`);
  } catch {
    return null;
  }
}

/** Throws only when Sourcify can't be reached (so "not verified" is never shown for an outage). */
export async function contractAbi(chain: ChainConfig, address: string): Promise<AbiLookup> {
  const chainId = chain.evmChainId;
  const [own, slot] = await Promise.all([sourcify(chainId, address), currentImplementation(chain, address)]);
  if (!own.verified) {
    // An unverified EIP-1967 proxy in front of verified code: the implementation's functions still describe it.
    const impl = slot ? await sourcify(chainId, slot).catch(() => null) : null;
    if (!slot || !impl?.verified) return { status: "not-verified" };
    return {
      status: "verified",
      abi: { name: impl.name, functions: impl.functions },
      exact: false,
      proxy: { implementation: slot, name: impl.name, verified: true, selfVerified: false },
    };
  }
  const implementation = slot ?? own.implementations[0]?.address ?? null;
  if (!implementation || implementation.toLowerCase() === address.toLowerCase()) {
    return { status: "verified", abi: { name: own.name, functions: own.functions }, exact: own.exact, proxy: null };
  }
  const impl = await sourcify(chainId, implementation).catch(() => null);
  const known = own.implementations.find((i) => i.address.toLowerCase() === implementation.toLowerCase());
  return {
    status: "verified",
    abi: {
      name: own.name,
      functions: impl?.verified ? mergeFunctions(impl.functions, own.functions) : own.functions,
    },
    exact: own.exact,
    proxy: {
      implementation,
      name: impl?.name || known?.name || "",
      verified: Boolean(impl?.verified),
      selfVerified: true,
    },
  };
}

export function resetContractAbis(): void {
  answers.clear();
}
