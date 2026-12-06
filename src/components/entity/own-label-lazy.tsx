"use client";

import { Suspense, lazy, useState } from "react";
import { IdleLine } from "./own-label-idle";
import type { OwnLabelStrings } from "./own-label-strings";

/**
 * The visitor's own label, with its code loaded after the page's main scripts (speed pass 2026-12-06). The control
 * needs the Address Book's address checks (every chain family's formats, about 20 KB compressed); the saved book lives
 * in this browser only, so the server draws the same "Add your label" line either way and nothing moves while the
 * code arrives. Pointing at or focusing the button starts loading it; a click before it has arrived opens the editor
 * as soon as it does.
 */
const load = () => import("./own-label");
const Control = lazy(() => load().then((m) => ({ default: m.OwnLabel })));
const Saved = lazy(() => load().then((m) => ({ default: m.SavedLabel })));

export function OwnLabel(props: { address: string; strings: OwnLabelStrings; bookHref: string }) {
  const [startEditing, setStartEditing] = useState(false);
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-2" data-testid="own-label" onPointerEnter={load} onFocus={load}>
          <IdleLine
            saved={null}
            strings={props.strings}
            bookHref={props.bookHref}
            onEdit={() => {
              void load();
              setStartEditing(true);
            }}
          />
        </div>
      }
    >
      <Control {...props} startEditing={startEditing} />
    </Suspense>
  );
}

/** The saved label beside an address link (transaction pages). Nothing when the address isn't in the book. */
export function SavedLabel({ address }: { address: string }) {
  return (
    <Suspense fallback={null}>
      <Saved address={address} />
    </Suspense>
  );
}
