import { V2_POOLS, dexOptions } from "@/lib/token-creator/onchain";

/** Networks with at least one v2 exchange in the list (test networks are the Token Creator's own concern). */
export function poolLookupChains(live: readonly string[]): string[] {
  return live.filter((chain) => v2Exchanges(chain).length > 0);
}

/** The network's v2 exchanges, main one first (Aerodrome-style ones flagged `solidly`). */
export function v2Exchanges(chain: string) {
  return dexOptions(chain).flatMap((d) =>
    d.kind === "v2" && d.factory && d.initCodeHash
      ? [{ id: d.id, name: d.name, factory: d.factory, initCodeHash: d.initCodeHash, solidly: d.solidly === true }]
      : [],
  );
}

/** The network's wrapped coin (the default second token). */
export function wrappedCoin(chain: string): { address: string; symbol: string } | null {
  const pool = V2_POOLS[chain as keyof typeof V2_POOLS];
  return pool ? { address: pool.wrapped, symbol: pool.wrappedSymbol } : null;
}
