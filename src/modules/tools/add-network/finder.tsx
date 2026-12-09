"use client";

import { lazy, Suspense } from "react";
import type { FinderProps } from "./finder-list";

// The list of 2,000+ networks and its code load only when this page opens (not when a link to it is prefetched).
const List = lazy(() => import("./finder-list"));

export function NetworkFinder(props: FinderProps) {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {props.s.loadingList}
        </p>
      }
    >
      <List {...props} />
    </Suspense>
  );
}
