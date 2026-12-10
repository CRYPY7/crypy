import "server-only";
import { getAddress } from "viem";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type SourceFile, parseEtherscanSources } from "@/lib/contracts/sources";
import { serverEnv } from "@/server/env";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { type Life, memoCache } from "@/server/memo";
import { readSavedOne, saveResults } from "@/server/saved/store";

/**
 * A contract's verified source from Etherscan API V2 (getsourcecode), the fallback when Sourcify doesn't have it
 * (many BNB Chain tokens are verified on BscScan only). One key covers every chain by `chainid`.
 *
 * API-cost: free plan (3 calls a second since Etherscan's 2026 change, 100,000 a day). Each contract costs at most one call a day: answers are kept
 * in memory and in the database (saved results, kind "contract-etherscan") for a day; "not verified" for 6 hours.
 * Calls are paced here (3 a second) and capped per day; past the cap, or without a key, or on a chain the key's plan
 * doesn't cover, the answer is "unknown" (never "not verified").
 */
export type EtherscanSource =
  | {
      status: "verified";
      name: string;
      compiler: string;
      optimizer: { enabled: boolean; runs: number } | null;
      evmVersion: string;
      license: string;
      /** The ABI as Etherscan gives it (parsed JSON; cleaned by the caller). */
      abi: unknown[];
      files: SourceFile[];
      /** Etherscan's own proxy detection. */
      implementation: string | null;
    }
  | { status: "missing" }
  | { status: "unknown"; reason: "no-key" | "chain" | "busy" | "error" };

const URL_V2 = "https://api.etherscan.io/v2/api";
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 6_000_000;
const PER_SECOND = 3;
export const DAILY_CAP = 50_000;
const HOUR = 3_600_000;

const answers = memoCache<EtherscanSource>(400);
/** Chains the key's plan refused (free plans don't cover every chain): not asked again for 6 hours. */
const refusedChains = new Map<number, number>();
const pace = { second: 0, inSecond: 0, day: "", inDay: 0 };

/** Takes one call slot (3 a second, DAILY_CAP a day); false when none is free. Exported for tests. */
export function takeEtherscanSlot(now = Date.now()): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  if (pace.day !== day) Object.assign(pace, { day, inDay: 0 });
  if (pace.inDay >= DAILY_CAP) return false;
  const second = Math.floor(now / 1000);
  if (pace.second !== second) Object.assign(pace, { second, inSecond: 0 });
  if (pace.inSecond >= PER_SECOND) return false;
  pace.inSecond += 1;
  pace.inDay += 1;
  return true;
}

export async function waitForEtherscanSlot(): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    if (takeEtherscanSlot()) return true;
    if (pace.inDay >= DAILY_CAP) return false;
    await new Promise((resolve) => setTimeout(resolve, 260));
  }
  return false;
}

/** Turns a getsourcecode answer into an EtherscanSource. Exported for tests. */
export function readSourceAnswer(json: unknown): EtherscanSource | "refused" {
  const answer = json as { status?: unknown; message?: unknown; result?: unknown };
  if (String(answer?.status) !== "1" || !Array.isArray(answer.result)) {
    const text = `${String(answer?.message ?? "")} ${typeof answer?.result === "string" ? answer.result : ""}`;
    if (/not supported|upgrade your api plan|chain|invalid api key|missing or invalid/i.test(text)) return "refused";
    throw new Error("etherscan answer not usable");
  }
  const first = answer.result[0] as Record<string, unknown> | undefined;
  const sourceCode = typeof first?.SourceCode === "string" ? first.SourceCode : "";
  if (!first || sourceCode.trim() === "") return { status: "missing" };
  let abi: unknown[] = [];
  try {
    const parsed = JSON.parse(String(first.ABI ?? ""));
    if (Array.isArray(parsed)) abi = parsed;
  } catch {
    // "Contract source code not verified" or junk: no ABI.
  }
  const name = sanitizeTokenText(String(first.ContractName ?? ""), 64);
  const implementation =
    String(first.Proxy ?? "") === "1" && /^0x[0-9a-fA-F]{40}$/.test(String(first.Implementation ?? ""))
      ? getAddress(String(first.Implementation))
      : null;
  const runs = Number(first.Runs);
  return {
    status: "verified",
    name,
    compiler: sanitizeTokenText(String(first.CompilerVersion ?? ""), 64),
    optimizer:
      first.OptimizationUsed === undefined
        ? null
        : { enabled: String(first.OptimizationUsed) === "1", runs: Number.isFinite(runs) ? runs : 0 },
    evmVersion: sanitizeTokenText(String(first.EVMVersion ?? ""), 32),
    license: sanitizeTokenText(String(first.LicenseType ?? ""), 32),
    abi,
    files: parseEtherscanSources(sourceCode, name),
    implementation,
  };
}

async function fetchSource(life: Life, chainId: number, address: string): Promise<EtherscanSource> {
  const key = serverEnv.ETHERSCAN_API_KEY;
  if (!key) return { status: "unknown", reason: "no-key" };
  const refused = refusedChains.get(chainId);
  if (refused && Date.now() - refused < 6 * HOUR) return { status: "unknown", reason: "chain" };
  const subject = address.toLowerCase();
  const saved = await readSavedOne<EtherscanSource>("contract-etherscan", subject, String(chainId));
  if (saved && (saved.data.status === "verified" || Date.now() - Date.parse(saved.savedAt) < 6 * HOUR)) {
    life.set({ revalidate: 3_600 });
    return saved.data;
  }
  if (!(await waitForEtherscanSlot())) {
    life.set({ revalidate: 60 });
    return { status: "unknown", reason: "busy" };
  }
  const query = new URLSearchParams({
    chainid: String(chainId),
    module: "contract",
    action: "getsourcecode",
    address: getAddress(address),
    apikey: key,
  });
  const response = await limitedFetch(`${URL_V2}?${query}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    discardBody(response);
    throw new Error(`etherscan HTTP ${response.status}`);
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    discardBody(response);
    throw new Error("etherscan answer too large");
  }
  const read = readSourceAnswer(await response.json());
  if (read === "refused") {
    refusedChains.set(chainId, Date.now());
    life.set({ revalidate: 3_600 });
    return { status: "unknown", reason: "chain" };
  }
  life.set({ revalidate: read.status === "verified" ? 86_400 : 21_600 });
  void saveResults("contract-etherscan", subject, [{ chain: String(chainId), data: read }]);
  return read;
}

/**
 * The contract's source on Etherscan or one of its chain explorers (BscScan, BaseScan…). "unknown" for an outage, a
 * missing key, a chain the plan doesn't cover or the daily cap; never throws.
 */
export function etherscanSource(chainId: number, address: string): Promise<EtherscanSource> {
  return answers
    .remember(`${chainId}|${address.toLowerCase()}`, (life) => fetchSource(life, chainId, address), 3_600_000)
    .catch(() => ({ status: "unknown", reason: "error" }) as const);
}

/** For tests. */
export function resetEtherscan(): void {
  answers.clear();
  refusedChains.clear();
  Object.assign(pace, { second: 0, inSecond: 0, day: "", inDay: 0 });
}
