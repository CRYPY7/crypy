"use client";

import { CircleHelp } from "lucide-react";
import { useState } from "react";
import { fill } from "../shared/ui";

/**
 * A "?" next to a label: shows a longer plain explanation under it (a real button, so it works with keyboard,
 * screen readers and touch, unlike a hover tooltip).
 */
export function InfoTip({ id, label, text, moreInfo }: { id: string; label: string; text: string; moreInfo: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-info`}
        aria-label={fill(moreInfo, { label })}
        title={fill(moreInfo, { label })}
        onClick={() => setOpen((v) => !v)}
        className="ms-1.5 inline-flex size-6 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
      </button>
      <span id={`${id}-info`} hidden={!open} className="mt-1 block rounded-lg bg-muted p-3 text-xs font-normal">
        {text}
      </span>
    </>
  );
}
