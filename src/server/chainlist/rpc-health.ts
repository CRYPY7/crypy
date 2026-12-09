import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { type RpcHealth, judgeRpc } from "@/lib/chainlist/health";
import { memoCache } from "@/server/memo";

const TIMEOUT_MS = 4_000;
const MAX_BYTES = 16_000;
const cache = memoCache<RpcHealth>(2_000);

/** Private, loopback, link-local and other non-public addresses: never contacted (the list is third-party data). */
export function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
    return v === "::1" || v === "::" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

async function call(url: string, method: string, params: unknown[]): Promise<{ result: unknown; ms: number }> {
  const started = performance.now();
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const ms = Math.round(performance.now() - started);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("answer too large");
  const body = JSON.parse(text) as { result?: unknown };
  return { result: body.result, ms };
}

/**
 * Checks one node of the bundled list from CRYPY's server: its chain ID (must match) and the age of its latest block.
 * Kept a minute per node. The caller must have checked that `url` is one of the chain's known nodes.
 */
export function checkRpc(chainId: number, url: string): Promise<RpcHealth> {
  return cache.remember(
    `${chainId}:${url}`,
    async (life) => {
      try {
        const host = new URL(url).hostname;
        const addresses = await lookup(host, { all: true });
        if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address))) return { status: "down" };
        const id = await call(url, "eth_chainId", []);
        const block = await call(url, "eth_getBlockByNumber", ["latest", false]).catch(() => null);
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
    },
    60_000,
  );
}
