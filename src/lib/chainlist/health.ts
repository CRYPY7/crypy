/**
 * Add Network (task 7): what a node check means. Pure, shared by the server check and the page.
 * A node may be added only when it answers with the chain ID the person chose; a slow node or an old latest block
 * is a warning, not a block.
 */
export type RpcHealth =
  | { status: "ok" | "slow" | "stale"; latencyMs: number; blockAgeSec: number | null }
  /** The node answered for a different chain: adding it would put the wrong network in the wallet. */
  | { status: "mismatch"; latencyMs: number; answeredChainId: number }
  | { status: "down" };

/** Slower than this is "slow" (amber). */
export const SLOW_MS = 1_500;
/** A latest block older than this is "stale" (amber): the node may be stuck. */
export const STALE_SEC = 600;

export function judgeRpc(
  wanted: number,
  answer: { chainIdHex: unknown; latencyMs: number; blockTimestampHex: unknown; nowSec: number },
): RpcHealth {
  const answered =
    typeof answer.chainIdHex === "string" && /^0x[0-9a-f]+$/i.test(answer.chainIdHex)
      ? Number.parseInt(answer.chainIdHex, 16)
      : null;
  if (answered === null) return { status: "down" };
  if (answered !== wanted) return { status: "mismatch", latencyMs: answer.latencyMs, answeredChainId: answered };
  const ts =
    typeof answer.blockTimestampHex === "string" && /^0x[0-9a-f]+$/i.test(answer.blockTimestampHex)
      ? Number.parseInt(answer.blockTimestampHex, 16)
      : null;
  const blockAgeSec = ts === null ? null : Math.max(0, answer.nowSec - ts);
  const status = blockAgeSec !== null && blockAgeSec > STALE_SEC ? "stale" : answer.latencyMs > SLOW_MS ? "slow" : "ok";
  return { status, latencyMs: answer.latencyMs, blockAgeSec };
}

/** Whether a node may be added to the wallet. */
export const canAdd = (health: RpcHealth | undefined): boolean =>
  !!health && (health.status === "ok" || health.status === "slow" || health.status === "stale");

/** The node to offer first: the fastest healthy one ("ok" before "slow"/"stale"), else null. */
export function bestRpc(results: ReadonlyMap<string, RpcHealth>): string | null {
  const rank = (h: RpcHealth) => (h.status === "ok" ? 0 : h.status === "slow" ? 1 : h.status === "stale" ? 2 : 9);
  let best: { url: string; rank: number; ms: number } | null = null;
  for (const [url, h] of results) {
    const r = rank(h);
    if (r === 9) continue;
    const ms = "latencyMs" in h ? h.latencyMs : Infinity;
    if (!best || r < best.rank || (r === best.rank && ms < best.ms)) best = { url, rank: r, ms };
  }
  return best?.url ?? null;
}
