import { ChainIcon } from "@/components/chain-icon";
import type { ChainEntry } from "@/lib/chainlist/build";

/** Shared by the server pages and the client list (no "use client": these run on both). */
export type AddNetworkStrings = Record<string, string> & {
  filter: Record<string, string>;
  health: Record<string, string>;
  nodeSource: Record<string, string>;
};

/** A network CRYPY supports: its site key (icon), translated name and own nodes. */
export interface SupportedNetwork {
  id: number;
  key: string;
  name: string;
  rpcs: string[];
}

/** A network as the page shows it: the list's entry, with CRYPY's own nodes first for the networks it supports. */
export interface ShownChain extends ChainEntry {
  supported: boolean;
  /** CRYPY's nodes (supported networks), shown before the list's. */
  ownRpcs: string[];
}

export function shownChain(chain: ChainEntry, supported: ReadonlyMap<number, SupportedNetwork>): ShownChain {
  const own = supported.get(chain.id);
  return { ...chain, name: own?.name ?? chain.name, supported: !!own, ownRpcs: own?.rpcs ?? [] };
}

/** A network's mark: CRYPY's own icon for the networks it supports, otherwise the first letter (no outside images). */
export function ChainMark({
  chain,
  keyOf,
  size = 28,
}: {
  chain: ChainEntry;
  keyOf: (id: number) => string | undefined;
  size?: 24 | 28;
}) {
  const key = keyOf(chain.id);
  if (key) return <ChainIcon chain={key} size={size} />;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground ${size === 24 ? "size-6" : "size-7"}`}
    >
      {Array.from(chain.name)[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
