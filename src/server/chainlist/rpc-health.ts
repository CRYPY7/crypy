import "server-only";
import { lookup as dnsLookup } from "node:dns/promises";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";
import { type RpcHealth, judgeRpc } from "@/lib/chainlist/health";
import { memoCache } from "@/server/memo";

const TIMEOUT_MS = 4_000;
const MAX_BYTES = 16_000;
/** Outbound node checks running at once, across all visitors. */
export const MAX_CONCURRENT = 10;
const cache = memoCache<RpcHealth>(2_000);

/** Private, loopback, link-local and other non-public addresses: never contacted (the list is third-party data). */
export function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
    return v === "::1" || v === "::" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("64:ff9b:");
  }
  if (isIP(ip) !== 4) return true;
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export type Resolver = (host: string) => Promise<{ address: string; family: number }[]>;
const systemResolver: Resolver = (host) => dnsLookup(host, { all: true, verbatim: true });

/**
 * Resolves a host once and vets every A/AAAA record: refused when there is none or when ANY is private. Returns the
 * address to connect to (the first one), so the connection can't be pointed elsewhere by a second lookup (DNS rebinding).
 */
export async function vetHost(host: string, resolve: Resolver = systemResolver) {
  if (isIP(host)) return null;
  const records = await resolve(host);
  if (records.length === 0 || records.some((r) => privateAddress(r.address))) return null;
  return records[0]!;
}

/** A lookup that only ever answers with the vetted address (Host and TLS name stay the URL's host name). */
export function pinnedLookup(address: string, family: number): LookupFunction {
  return ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    if (options?.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  }) as LookupFunction;
}

let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function post(
  url: URL,
  lookup: LookupFunction,
  method: string,
  params: unknown[],
): Promise<{ result: unknown; ms: number }> {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const req = request(
      {
        protocol: "https:",
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
        lookup,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const ms = Math.round(performance.now() - started);
        // Redirects aren't followed: the new address wasn't vetted.
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.destroy();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) return res.destroy(new Error("answer too large"));
          chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          try {
            resolve({
              result: (JSON.parse(Buffer.concat(chunks).toString("utf8")) as { result?: unknown }).result,
              ms,
            });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

/**
 * Checks one node of the bundled list from CRYPY's server: its chain ID (must match) and the age of its latest block.
 * Kept a minute per node. The caller must have checked that `url` is one of the chain's known nodes.
 */
export function checkRpc(chainId: number, url: string, resolve: Resolver = systemResolver): Promise<RpcHealth> {
  return cache.remember(
    `${chainId}:${url}`,
    (life) =>
      slot(async () => {
        try {
          const target = new URL(url);
          if (target.protocol !== "https:") return { status: "down" };
          const vetted = await vetHost(target.hostname, resolve);
          if (!vetted) return { status: "down" };
          const lookup = pinnedLookup(vetted.address, vetted.family);
          const id = await post(target, lookup, "eth_chainId", []);
          const block = await post(target, lookup, "eth_getBlockByNumber", ["latest", false]).catch(() => null);
          const ts = (block?.result as { timestamp?: unknown } | null)?.timestamp;
          return judgeRpc(chainId, {
            chainIdHex: id.result,
            latencyMs: id.ms,
            blockTimestampHex: ts,
            nowSec: Math.floor(Date.now() / 1000),
          });
        } catch {
          life.set({ revalidate: 30 });
          return { status: "down" };
        }
      }),
    60_000,
  );
}
