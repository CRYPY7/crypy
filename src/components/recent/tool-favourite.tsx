"use client";

import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { readToolPrefs, recordToolVisit, setFavourite, toolPrefsEvent } from "./tool-prefs";

/** Tool page (F-283): records the visit in this browser's recent tools and toggles the tool as a favourite. */
export function ToolFavourite({ id, add, remove }: { id: string; add: string; remove: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    recordToolVisit(id);
    const load = () => setOn(readToolPrefs().favourites.includes(id));
    load();
    window.addEventListener(toolPrefsEvent, load);
    return () => window.removeEventListener(toolPrefsEvent, load);
  }, [id]);
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid="tool-favourite"
      onClick={() => setFavourite(id, !on)}
      className="ms-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm hover:border-primary"
    >
      <Star className={cn("size-4", on && "fill-current text-primary")} aria-hidden="true" />
      {on ? remove : add}
    </button>
  );
}
