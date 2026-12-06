"use client";

import { Tag, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { labelOf, matchAddress, setLabel } from "@/modules/tools/address-book/book";
import { useBook, writeSaved } from "@/modules/tools/address-book/store";
import { fill } from "@/modules/tools/shared/ui";
import { IdleLine } from "./own-label-idle";
import type { OwnLabelStrings } from "./own-label-strings";

export type { OwnLabelStrings };

/**
 * The visitor's own label for an address (F-014), from the Address Book kept in this browser. Shown under the address
 * on its pages, with add/rename/remove in place. When the address only looks like a saved one (same first and last
 * characters), a warning is shown instead: that is how address poisoning catches people. Never sent anywhere.
 */
export function OwnLabel({
  address,
  strings,
  bookHref,
  startEditing = false,
}: {
  address: string;
  strings: OwnLabelStrings;
  bookHref: string;
  /** Open in the editor (the visitor pressed "Add your label" while this control was still loading). */
  startEditing?: boolean;
}) {
  const id = useId();
  const book = useBook();
  const saved = labelOf(book, address);
  const match = saved ? null : matchAddress(book, address, "evm");
  const [editing, setEditing] = useState(startEditing);
  const [text, setText] = useState("");
  const [error, setError] = useState<keyof OwnLabelStrings["errors"] | null>(null);

  const open = () => {
    setText(saved?.label ?? "");
    setError(null);
    setEditing(true);
  };
  const save = (value: string) => {
    const result = setLabel(book, address, value);
    if (!result.ok) return setError(result.error);
    writeSaved(result.book);
    setEditing(false);
  };

  return (
    <div className="flex flex-col gap-2" data-testid="own-label">
      {match?.kind === "lookalike" && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-critical/50 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-critical" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              {fill(strings.lookalike, { label: match.entries.map((e) => e.label).join(", ") })}
            </p>
            <p className="text-muted-foreground">{strings.lookalikeText}</p>
          </div>
        </div>
      )}
      {editing ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(text);
          }}
        >
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            <label htmlFor={`${id}-label`} className="text-sm font-medium">
              {strings.inputLabel}
            </label>
            <input
              id={`${id}-label`}
              autoFocus
              maxLength={40}
              autoComplete="off"
              value={text}
              placeholder={strings.placeholder}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={`${id}-error`}
              onChange={(event) => setText(event.target.value)}
              className="h-10 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25"
            />
          </div>
          <button
            type="submit"
            className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {strings.save}
          </button>
          {saved && (
            <button
              type="button"
              onClick={() => save("")}
              className="h-10 rounded-lg border px-3 text-sm hover:bg-muted"
            >
              {strings.remove}
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="h-10 rounded-lg px-3 text-sm hover:bg-muted"
          >
            {strings.cancel}
          </button>
          <p id={`${id}-error`} className="w-full text-sm text-critical empty:hidden">
            {error ? strings.errors[error] : ""}
          </p>
        </form>
      ) : (
        <IdleLine saved={saved?.label ?? null} strings={strings} bookHref={bookHref} onEdit={open} />
      )}
    </div>
  );
}

/** The saved label only, beside an address link (transaction pages). Nothing when the address isn't in the book. */
export function SavedLabel({ address }: { address: string }) {
  const book = useBook();
  const saved = labelOf(book, address);
  if (!saved) return null;
  return (
    <span className="ms-1.5 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      <Tag className="size-3" aria-hidden="true" />
      {saved.label}
    </span>
  );
}
