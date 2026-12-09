"use client";

import { lazy, Suspense, useSyncExternalStore } from "react";
import type { FinderProps } from "./finder-list";

// The list of 2,000+ networks and its code load only when this page opens (not when a link to it is prefetched).
const List = lazy(() => import("./finder-list"));

const noop = () => () => {};

/**
 * Rendered in the browser only: the server sends just the "Loading…" line. The list reads the address bar and fetches
 * its data on mount, so a server copy would only be a placeholder; without it, a streamed copy can never sit next to
 * the live one in the page (found 2026-12-09: a hidden streamed copy was briefly visible to tests on slow loads).
 */
export function NetworkFinder(props: FinderProps) {
  const browser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const loading = (
    <p className="text-sm text-muted-foreground" aria-busy="true">
      {props.s.loadingList}
    </p>
  );
  if (!browser) return loading;
  return (
    <Suspense fallback={loading}>
      <List {...props} />
    </Suspense>
  );
}
