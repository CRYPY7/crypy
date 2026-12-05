"use client";

import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import { TOKEN_WATCH_KEY, isWatched, parseWatched, toggleWatched } from "@/lib/token-watch/list";
import { cn } from "@/lib/utils";

/** F-221: follow this token in the browser's token watchlist (no account; kept in localStorage). */
export function TokenStarButton({
  chain,
  address,
  symbol,
  max,
  labels,
}: {
  chain: string;
  address: string;
  symbol: string;
  /** The plan's limit (`tokenWatchItems`). */
  max: number;
  labels: { add: string; remove: string; full: string };
}) {
  const [watched, setWatched] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setWatched(isWatched(parseWatched(localStorage.getItem(TOKEN_WATCH_KEY)), chain, address));
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [chain, address]);

  const toggle = () => {
    const list = parseWatched(localStorage.getItem(TOKEN_WATCH_KEY));
    const next = toggleWatched(list, { chain, address, symbol }, Date.now(), max);
    setFull(next.full);
    if (next.full) return;
    localStorage.setItem(TOKEN_WATCH_KEY, JSON.stringify(next.list));
    setWatched(isWatched(next.list, chain, address));
  };

  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={watched}
        data-testid="token-star"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted"
      >
        <Star className={cn("size-4", watched && "fill-current")} aria-hidden="true" />
        {watched ? labels.remove : labels.add}
      </button>
      {full && (
        <span role="alert" className="px-3 text-xs text-high">
          {labels.full}
        </span>
      )}
    </span>
  );
}
