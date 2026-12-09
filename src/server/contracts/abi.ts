import "server-only";
import { type AbiEvent, getAddress } from "viem";
import { type ChainConfig } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import {
  type AbiError,
  type ContractAbi,
  cleanErrors,
  cleanEvents,
  cleanFunctions,
  mergeErrors,
  mergeEvents,
  mergeFunctions,
} from "@/lib/contracts/abi";
import { type SourceFile, cleanSourceMap, mainFirst } from "@/lib/contracts/sources";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { type Life, memoCache } from "@/server/memo";
import { type EtherscanSource, etherscanSource } from "./etherscan";
import { type ProxyKind, detectProxy } from "./proxy";

/**
 * A contract's verified ABI (F-186, F-024): Sourcify first (free, open, matched against the deployed bytecode), then
 * Etherscan API V2 (BscScan, BaseScan…) for contracts verified on an explorer only. Proxies are read on-chain
 * (server/contracts/proxy.ts: EIP-1167 clones, EIP-1967 and beacons, EIP-1822, ZeppelinOS, EIP-2535 diamonds), so an
 * upgraded proxy shows its current code; a diamond shows every facet's functions.
 */
export type VerificationState = {
  sourcify: "exact" | "partial" | "none" | "unknown";
  etherscan: "verified" | "missing" | "unknown";
};

export interface ProxyLookup {
  /** "sourcify": a proxy Sourcify reported that no on-chain check recognised. */
  kind: ProxyKind | "sourcify";
  implementation: string;
  name: string;
  verified: boolean;
  /** false: only the implementation's source is published. */
  selfVerified: boolean;
  beacon?: string;
  /** Diamonds: each facet, with its contract name when verified. */
  facets?: { address: string; name: string; verified: boolean }[];
}

export interface Creation {
  creator: string | null;
  tx: string | null;
  block: number | null;
}

export type AbiLookup =
  | {
      status: "verified";
      abi: ContractAbi;
      /** Exact match: the metadata hash matches too (Sourcify "exact_match"). */
      exact: boolean;
      /** Where the contract's ABI came from. */
      source: "sourcify" | "etherscan";
      verification: VerificationState;
      compiler: string | null;
      creation: Creation | null;
      proxy: ProxyLookup | null;
    }
  | { status: "not-verified"; verification: VerificationState; proxy: ProxyLookup | null };

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 4_000_000;
const MAX_SOURCE_BYTES = 12_000_000;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;

interface SourcifyAnswer {
  verified: boolean;
  exact: boolean;
  name: string;
  compiler: string | null;
  functions: ContractAbi["functions"];
  events: AbiEvent[];
  /** Custom errors (absent in answers saved before errors were kept). */
  errors?: AbiError[];
  implementations: { address: string; name: string }[];
  creation: Creation | null;
}

const NONE: SourcifyAnswer = {
  verified: false,
  exact: false,
  name: "",
  compiler: null,
  functions: [],
  events: [],
  implementations: [],
  creation: null,
};

const answers = memoCache<SourcifyAnswer>(500);

function sourcify(chainId: number, address: string): Promise<SourcifyAnswer> {
  return answers.remember(
    `${chainId}|${address.toLowerCase()}`,
    (life) => sourcifyRead(life, chainId, address),
    3_600_000,
  );
}

/** Sourcify v2's answer for one contract → SourcifyAnswer. Exported for tests. */
export function readSourcifyAnswer(json: unknown): SourcifyAnswer {
  const j = json as {
    match?: unknown;
    abi?: unknown;
    compilation?: { name?: unknown; compilerVersion?: unknown };
    deployment?: { transactionHash?: unknown; blockNumber?: unknown; deployer?: unknown };
    proxyResolution?: { isProxy?: unknown; implementations?: { address?: unknown; name?: unknown }[] };
  };
  const match = typeof j?.match === "string" ? j.match : "";
  if (match !== "match" && match !== "exact_match") return NONE;
  const implementations =
    j.proxyResolution?.isProxy === true && Array.isArray(j.proxyResolution.implementations)
      ? j.proxyResolution.implementations.flatMap((i) =>
          typeof i?.address === "string" && ADDRESS.test(i.address)
            ? [
                {
                  address: getAddress(i.address),
                  name: typeof i.name === "string" ? sanitizeTokenText(i.name, 64) : "",
                },
              ]
            : [],
        )
      : [];
  const d = j.deployment;
  const block = Number(d?.blockNumber);
  const creation: Creation = {
    creator: typeof d?.deployer === "string" && ADDRESS.test(d.deployer) ? d.deployer.toLowerCase() : null,
    tx: typeof d?.transactionHash === "string" && HASH.test(d.transactionHash) ? d.transactionHash : null,
    block: Number.isSafeInteger(block) && block > 0 ? block : null,
  };
  return {
    verified: true,
    exact: match === "exact_match",
    name: typeof j.compilation?.name === "string" ? sanitizeTokenText(j.compilation.name, 64) : "",
    compiler:
      typeof j.compilation?.compilerVersion === "string" ? sanitizeTokenText(j.compilation.compilerVersion, 64) : null,
    functions: cleanFunctions(j.abi),
    events: cleanEvents(j.abi),
    errors: cleanErrors(j.abi),
    implementations,
    creation: creation.creator || creation.tx || creation.block ? creation : null,
  };
}

async function sourcifyRead(life: Life, chainId: number, address: string): Promise<SourcifyAnswer> {
  const response = await limitedFetch(
    `https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=abi,proxyResolution,compilation,deployment`,
    { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } },
  );
  if (response.status === 404) {
    discardBody(response);
    life.set({ revalidate: 3600 });
    return NONE;
  }
  if (!response.ok) {
    discardBody(response);
    throw new Error(`Sourcify HTTP ${response.status}`);
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    discardBody(response);
    throw new Error("Sourcify answer too large");
  }
  const read = readSourcifyAnswer(await response.json());
  life.set({ revalidate: read.verified ? 86_400 : 3_600 });
  return read;
}

/** One contract's own verified source, from Sourcify or (fallback, or `explorer: "always"`) an Etherscan explorer. */
interface OwnSource extends SourcifyAnswer {
  via: "sourcify" | "etherscan" | null;
  verification: VerificationState;
}

export type ExplorerMode = "fallback" | "always";

function etherscanState(answer: EtherscanSource | undefined): VerificationState["etherscan"] {
  return !answer || answer.status === "unknown" ? "unknown" : answer.status;
}

/** Throws only when no source could be asked (Sourcify down and the explorer unknown), never for "not verified". */
async function ownSource(chain: ChainConfig, address: string, explorer: ExplorerMode): Promise<OwnSource> {
  const chainId = chain.evmChainId;
  const early = explorer === "always" ? etherscanSource(chainId, address) : undefined;
  const fromSourcify = await sourcify(chainId, address).catch(() => null);
  const fromExplorer =
    early !== undefined ? await early : fromSourcify?.verified ? undefined : await etherscanSource(chainId, address);
  const verification: VerificationState = {
    sourcify:
      fromSourcify === null ? "unknown" : fromSourcify.verified ? (fromSourcify.exact ? "exact" : "partial") : "none",
    etherscan: etherscanState(fromExplorer),
  };
  if (fromSourcify?.verified) return { ...fromSourcify, via: "sourcify", verification };
  if (fromExplorer?.status === "verified") {
    return {
      verified: true,
      exact: false,
      via: "etherscan",
      name: fromExplorer.name,
      compiler: fromExplorer.compiler || null,
      functions: cleanFunctions(fromExplorer.abi),
      events: cleanEvents(fromExplorer.abi),
      errors: cleanErrors(fromExplorer.abi),
      implementations: fromExplorer.implementation ? [{ address: fromExplorer.implementation, name: "" }] : [],
      creation: null,
      verification,
    };
  }
  if (fromSourcify === null && fromExplorer?.status !== "missing") throw new Error("no source service answered");
  return { ...NONE, via: null, verification };
}

function verifiedLookup(own: OwnSource, abi: ContractAbi, proxy: ProxyLookup | null, exact: boolean): AbiLookup {
  return {
    status: "verified",
    abi,
    exact,
    source: own.via ?? "sourcify",
    verification: own.verification,
    compiler: own.compiler,
    creation: own.creation,
    proxy,
  };
}

/**
 * Throws only when no source service can be reached (so "not verified" is never shown for an outage).
 * `explorer: "always"` also asks the Etherscan explorer when Sourcify has the contract (the Contract Reader shows both
 * ticks); the default asks it only when Sourcify doesn't.
 */
export async function contractAbi(
  chain: ChainConfig,
  address: string,
  options: { explorer?: ExplorerMode } = {},
): Promise<AbiLookup> {
  const [own, onChain] = await Promise.all([
    ownSource(chain, address, options.explorer ?? "fallback"),
    detectProxy(chain, address),
  ]);
  const self = address.toLowerCase();
  const targets = (onChain?.implementations ?? own.implementations.map((i) => i.address)).filter(
    (a) => a.toLowerCase() !== self,
  );
  if (targets.length === 0) {
    if (!own.verified) return { status: "not-verified", verification: own.verification, proxy: null };
    return verifiedLookup(
      own,
      { name: own.name, functions: own.functions, events: own.events, errors: own.errors ?? [] },
      null,
      own.exact,
    );
  }
  const impls = await Promise.all(targets.map((a) => ownSource(chain, a, "fallback").catch(() => null)));
  const first = impls[0];
  const known = own.implementations.find((i) => i.address.toLowerCase() === targets[0]!.toLowerCase());
  const kind = onChain?.kind ?? "sourcify";
  const proxy: ProxyLookup = {
    kind,
    implementation: targets[0]!,
    name: kind === "diamond" ? own.name : first?.name || known?.name || "",
    verified: kind === "diamond" ? impls.some((i) => i?.verified) : Boolean(first?.verified),
    selfVerified: own.verified,
    ...(onChain?.beacon ? { beacon: onChain.beacon } : {}),
    ...(kind === "diamond"
      ? {
          facets: targets.map((a, i) => ({
            address: a,
            name: impls[i]?.name ?? "",
            verified: Boolean(impls[i]?.verified),
          })),
        }
      : {}),
  };
  const verifiedImpls = impls.filter((i): i is OwnSource => Boolean(i?.verified));
  if (!own.verified && verifiedImpls.length === 0)
    return { status: "not-verified", verification: own.verification, proxy };
  const abi: ContractAbi = {
    name: own.verified ? own.name : (first?.name ?? ""),
    functions: mergeFunctions(...verifiedImpls.map((i) => i.functions), own.functions),
    events: mergeEvents(...verifiedImpls.map((i) => i.events), own.events),
    errors: mergeErrors(...verifiedImpls.map((i) => i.errors), own.errors),
  };
  const base = own.verified ? own : verifiedImpls[0]!;
  return verifiedLookup(
    { ...base, verification: own.verification, creation: own.creation },
    abi,
    proxy,
    own.verified && own.exact,
  );
}

// ---- Source files (Source tab) ---------------------------------------------------------------------------------

export interface ContractSources {
  via: "sourcify" | "etherscan";
  name: string;
  compiler: string | null;
  files: SourceFile[];
}

const sourceFiles = memoCache<ContractSources | null>(40);

async function sourcifyFiles(life: Life, chainId: number, address: string): Promise<ContractSources | null> {
  const response = await limitedFetch(
    `https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=sources,compilation`,
    { signal: AbortSignal.timeout(TIMEOUT_MS * 2), headers: { accept: "application/json" } },
  );
  if (response.status === 404) {
    discardBody(response);
    return null;
  }
  if (!response.ok) {
    discardBody(response);
    throw new Error(`Sourcify HTTP ${response.status}`);
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) {
    discardBody(response);
    throw new Error("Sourcify answer too large");
  }
  const json = (await response.json()) as {
    match?: unknown;
    sources?: unknown;
    compilation?: { name?: unknown; compilerVersion?: unknown };
  };
  life.set({ revalidate: 86_400 });
  if (json.match !== "match" && json.match !== "exact_match") return null;
  const name = typeof json.compilation?.name === "string" ? sanitizeTokenText(json.compilation.name, 64) : "";
  const files = mainFirst(cleanSourceMap(json.sources), name);
  if (files.length === 0) return null;
  return {
    via: "sourcify",
    name,
    compiler:
      typeof json.compilation?.compilerVersion === "string"
        ? sanitizeTokenText(json.compilation.compilerVersion, 64)
        : null,
    files,
  };
}

/** The verified source files: Sourcify's, else the explorer's. null when neither has them; throws on an outage. */
export function contractSources(chain: ChainConfig, address: string): Promise<ContractSources | null> {
  const chainId = chain.evmChainId;
  return sourceFiles.remember(
    `${chainId}|${address.toLowerCase()}`,
    async (life) => {
      const fromSourcify = await sourcifyFiles(life, chainId, address).catch(() => undefined);
      if (fromSourcify) return fromSourcify;
      const fromExplorer = await etherscanSource(chainId, address);
      if (fromExplorer.status === "verified" && fromExplorer.files.length > 0) {
        life.set({ revalidate: 86_400 });
        return {
          via: "etherscan",
          name: fromExplorer.name,
          compiler: fromExplorer.compiler || null,
          files: fromExplorer.files,
        };
      }
      if (fromSourcify === undefined && fromExplorer.status === "unknown")
        throw new Error("no source service answered");
      life.set({ revalidate: 3_600 });
      return null;
    },
    3_600_000,
  );
}

export function resetContractAbis(): void {
  answers.clear();
  sourceFiles.clear();
}
