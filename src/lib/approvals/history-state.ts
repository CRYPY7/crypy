import type { ChainState } from "@/lib/approvals/history";

/** States in which nothing of the wallet's history was read on a network. */
const UNREAD: ReadonlySet<ChainState> = new Set(["failed", "budget", "unavailable"]);

/**
 * True when a finished history read nothing on any network (CRYPY's side: failed, today's allowance used up, not
 * available). Such a result isn't an empty history: the page says so, the day's use is given back and it is never
 * shared. Browser-safe and kept apart from history.ts so the page doesn't load its decoder.
 */
export function nothingRead(chains: readonly { state: ChainState }[]): boolean {
  return chains.length > 0 && chains.every((c) => UNREAD.has(c.state));
}
