import "server-only";
import { type PublicClient, createPublicClient } from "viem";
import type { TronChainConfig } from "@/config/tron";
import { limitedFetch } from "@/server/http/limit";
import { serverEnv } from "@/server/env";
import {
  COOL_DOWN_MS,
  type Provider,
  coolDownFor,
  isCoolingDown,
  providerLabel,
  rankedFallback,
  recordUsage,
} from "../evm/providers";

/**
 * Tron providers (step 1). Two kinds of reads, each with free fallbacks and the same daily meter as EVM:
 *
 * - **JSON-RPC** (eth_call, eth_getBalance): Alchemy's Tron endpoint (shares the Alchemy budget), then any extras
 *   from TRON_RPC_URLS, then PublicNode and TronGrid's public JSON-RPC. Read with viem over the ranked rotation.
 *   Tron has no Multicall3 at the usual address, so reads go out as JSON-RPC batches instead.
 * - **Tron's own HTTP API** (/wallet/getaccount, /wallet/gettransactionbyid…): PublicNode, then TronGrid. Alchemy
 *   doesn't serve it (checked 2026-12-08).
 * - **TronGrid's index** (/v1/accounts/…): TronGrid only, with the optional free key in TRON-PRO-API-KEY.
 *
 * Hosts are fixed here or in the server's settings; nothing a visitor sends becomes a URL.
 */
const HTTP_TIMEOUT_MS = 6_000;
/** Answers bigger than this are refused (a full account or transaction is a few kilobytes). */
const MAX_ANSWER_BYTES = 2_000_000;

export function tronJsonRpcProviders(chain: TronChainConfig): Provider[] {
  const list: Provider[] = [];
  if (serverEnv.ALCHEMY_API_KEY) {
    list.push({
      name: "alchemy",
      kind: "alchemy",
      url: `https://${chain.alchemyNetwork}.g.alchemy.com/v2/${serverEnv.ALCHEMY_API_KEY}`,
    });
  }
  for (const url of serverEnv.TRON_RPC_URLS) list.push({ name: providerLabel(url), kind: "extra", url });
  for (const url of chain.publicJsonRpcUrls) list.push({ name: `public:${providerLabel(url)}`, kind: "public", url });
  list.push({ name: "public:trongrid.io", kind: "public", url: `${chain.tronGridUrl}/jsonrpc` });
  return list;
}

let client: PublicClient | null = null;

/** One viem client over the Tron JSON-RPC rotation (addresses as 20-byte hex: see `tronToEvmHex`). */
export function getTronClient(chain: TronChainConfig): PublicClient {
  client ??= createPublicClient({ transport: rankedFallback(tronJsonRpcProviders(chain)) }) as PublicClient;
  return client;
}

export class TronHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "TronHttpError";
  }
}

interface HttpProvider extends Provider {
  headers: Record<string, string>;
}

function tronGrid(chain: TronChainConfig): HttpProvider {
  return {
    name: "trongrid.io",
    // Counted as a public node without a key (no plan to meter), as an extra provider with one.
    kind: serverEnv.TRONGRID_API_KEY ? "extra" : "public",
    url: chain.tronGridUrl,
    headers: serverEnv.TRONGRID_API_KEY ? { "TRON-PRO-API-KEY": serverEnv.TRONGRID_API_KEY } : {},
  };
}

function httpProviders(chain: TronChainConfig): HttpProvider[] {
  return [
    ...chain.publicHttpUrls.map((url) => ({
      name: `public:${providerLabel(url)}`,
      kind: "public" as const,
      url,
      headers: {},
    })),
    tronGrid(chain),
  ];
}

async function ask(provider: HttpProvider, path: string, init: RequestInit): Promise<unknown> {
  recordUsage(provider, path);
  let response: Response;
  try {
    response = await limitedFetch(`${provider.url}${path}`, {
      ...init,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...provider.headers,
      },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    coolDownFor(provider, COOL_DOWN_MS);
    throw new TronHttpError(error instanceof Error ? error.message : "request failed", null);
  }
  if (response.status === 429 || response.status === 403 || response.status >= 500) {
    coolDownFor(provider, COOL_DOWN_MS);
    throw new TronHttpError(`HTTP ${response.status}`, response.status);
  }
  if (!response.ok) throw new TronHttpError(`HTTP ${response.status}`, response.status);
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_ANSWER_BYTES) throw new TronHttpError("answer too large", response.status);
  const text = await response.text();
  if (text.length > MAX_ANSWER_BYTES) throw new TronHttpError("answer too large", response.status);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new TronHttpError("not JSON", response.status);
  }
}

/**
 * A call to Tron's own HTTP API (POST /wallet/…), tried on each free endpoint in turn. The answer is untrusted: the
 * caller checks its shape.
 */
export async function tronWallet(chain: TronChainConfig, path: `/wallet/${string}`, body: object): Promise<unknown> {
  let last: unknown = new TronHttpError("no provider", null);
  const providers = httpProviders(chain);
  const awake = providers.filter((p) => !isCoolingDown(p));
  for (const provider of awake.length > 0 ? awake : providers) {
    try {
      return await ask(provider, path, { method: "POST", body: JSON.stringify(body) });
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

/** A read from TronGrid's free index (GET /v1/…); query values are encoded here. */
export async function tronGridIndex(
  chain: TronChainConfig,
  path: `/v1/${string}`,
  query: Record<string, string | number | boolean> = {},
): Promise<unknown> {
  const search = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
  const provider = tronGrid(chain);
  if (isCoolingDown(provider)) throw new TronHttpError("TronGrid is resting", null);
  return ask(provider, search ? `${path}?${search}` : path, { method: "GET" });
}

/** Whether TronGrid has a key (without one, it is strictly rate-limited). */
export function tronGridKeyed(): boolean {
  return Boolean(serverEnv.TRONGRID_API_KEY);
}
