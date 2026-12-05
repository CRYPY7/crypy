"use client";

import { CircleHelp } from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";
import { fill } from "../shared/ui";

/** Shared words of every "?" panel on a page, and the guide its "Learn more" links point to. */
export interface HelpStrings {
  /** "More about: {label}" (the button's name). */
  moreInfo: string;
  example: string;
  learnMore: string;
  /** The beginner's guide; a panel's `learn` is a section id on it. Null: no "Learn more" links. */
  guide: string | null;
}

const HelpContext = createContext<HelpStrings | null>(null);

export function HelpProvider({ strings, children }: { strings: HelpStrings; children: ReactNode }) {
  return <HelpContext.Provider value={strings}>{children}</HelpContext.Provider>;
}

/**
 * A "?" next to a label: shows a longer plain explanation under it, with an optional one-line example and a "Learn
 * more" link to the guide (a real button, so it works with keyboard, screen readers and touch, unlike a hover tooltip).
 */
export function InfoTip({
  id,
  label,
  text,
  example,
  learn,
  moreInfo,
}: {
  id: string;
  label: string;
  text: string;
  example?: string;
  /** Section id of the guide. */
  learn?: string;
  /** Only where no HelpProvider is around. */
  moreInfo?: string;
}) {
  const [open, setOpen] = useState(false);
  const help = useContext(HelpContext);
  const name = fill(help?.moreInfo ?? moreInfo ?? "{label}", { label });
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-info`}
        aria-label={name}
        title={name}
        onClick={() => setOpen((v) => !v)}
        className="ms-1.5 inline-flex size-6 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
      </button>
      <span
        id={`${id}-info`}
        hidden={!open}
        className="mt-1 block rounded-lg bg-muted p-3 text-xs font-normal text-foreground"
      >
        {text}
        {example && help && (
          <span className="mt-1.5 block">
            <strong>{help.example}:</strong> {example}
          </span>
        )}
        {learn && help?.guide && (
          <a href={`${help.guide}#${learn}`} className="mt-1.5 block font-medium text-primary hover:underline">
            {help.learnMore}
          </a>
        )}
      </span>
    </>
  );
}
