"use client";

import { Pencil, Tag } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { OwnLabelStrings } from "./own-label-strings";

/**
 * The label line when not editing: the saved label (if any), "Add your label" / "Rename", and where it is kept.
 * Shared by the full control and its loading placeholder (own-label-lazy.tsx), so both draw exactly the same line.
 */
export function IdleLine({
  saved,
  strings,
  bookHref,
  onEdit,
}: {
  saved: string | null;
  strings: OwnLabelStrings;
  bookHref: string;
  /** Absent while the control's code is still loading: the button is shown but does nothing yet. */
  onEdit?: () => void;
}) {
  // False in the server's HTML and until React has attached here: a tap that early would do nothing, so the button
  // says it isn't ready yet (aria-disabled, no visual change) instead of swallowing the tap silently.
  const live = useSyncExternalStore(noop, yes, no);
  const ready = live && Boolean(onEdit);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {saved && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 font-medium text-primary"
          data-testid="own-label-value"
        >
          <Tag className="size-3.5" aria-hidden="true" />
          {saved}
        </span>
      )}
      <button
        type="button"
        onClick={ready ? onEdit : undefined}
        aria-disabled={ready ? undefined : true}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-primary hover:underline"
      >
        {saved ? <Pencil className="size-3.5" aria-hidden="true" /> : <Tag className="size-3.5" aria-hidden="true" />}
        {saved ? strings.edit : strings.add}
      </button>
      <span className="text-xs text-muted-foreground">
        {strings.local}{" "}
        <Link href={bookHref} prefetch={false} className="text-primary underline underline-offset-2">
          {strings.book}
        </Link>
      </span>
    </div>
  );
}

const noop = () => () => {};
const yes = () => true;
const no = () => false;
