import "server-only";
import { type ChainKey, getChain } from "@/config/chains";
import { knownDelegate } from "@/config/known-delegates";
import type { AddressLookup } from "@/lib/chains/types";
import { sourcifyVerified } from "@/server/security/external";
import { addressFlags } from "@/server/security/lists";

/**
 * EIP-7702 delegation check (F-046). A wallet that delegated runs the delegate contract's code whenever it is called,
 * so whoever wrote that code can act for the wallet. For each chain where the address is delegated: who the delegate
 * is, as far as anyone can tell.
 *
 *  - drainer: CRYPY's list of known sweeper contracts or ScamSniffer's scam list names it (the key is compromised);
 *  - wallet:  a smart-account contract from a known wallet maker (a fact about the code, not a safety promise);
 *  - unknown: anything else. Not proof of a problem, but most delegations seen in the wild point to sweepers.
 */
export type DelegateStatus = "drainer" | "wallet" | "unknown";

export interface DelegationView {
  chain: ChainKey;
  delegate: string;
  status: DelegateStatus;
  /** CRYPY's name for it, when known. */
  name: string | null;
  /** Where a known delegate was confirmed (publisher's page or security report). */
  confirmedAt: string | null;
  /** Public lists that name the delegate as a scam address. */
  lists: ("scamsniffer" | "crypy")[];
  /** Whether the delegate's source code is published and matches (Sourcify). */
  source: "verified" | "not-found" | "unknown";
}

const SOURCE_WAIT_MS = 2_500;

export async function describeDelegations(lookups: readonly AddressLookup[]): Promise<DelegationView[]> {
  const delegated = lookups.filter((l): l is AddressLookup & { delegate: string } =>
    Boolean(l.delegated && l.delegate),
  );
  if (delegated.length === 0) return [];
  const flags = await addressFlags(delegated.map((l) => l.delegate)).catch(() => ({ flagged: {}, listAt: null }));
  return Promise.all(
    delegated.map(async (l) => {
      const known = knownDelegate(l.delegate);
      const lists = (flags.flagged as Record<string, ("scamsniffer" | "crypy")[]>)[l.delegate.toLowerCase()] ?? [];
      const chainId = getChain(l.chain)?.evmChainId;
      const source = chainId
        ? await Promise.race([
            sourcifyVerified(chainId, l.delegate)
              .then((r) => r.source.status)
              .catch(() => "unknown" as const),
            new Promise<"unknown">((resolve) => setTimeout(() => resolve("unknown"), SOURCE_WAIT_MS)),
          ])
        : "unknown";
      const status: DelegateStatus =
        lists.length > 0 || known?.kind === "drainer" ? "drainer" : known?.kind === "wallet" ? "wallet" : "unknown";
      return {
        chain: l.chain,
        delegate: l.delegate,
        status,
        name: known?.name ?? null,
        confirmedAt: known?.source ?? null,
        lists,
        source,
      } satisfies DelegationView;
    }),
  );
}
