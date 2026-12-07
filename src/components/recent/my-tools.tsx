"use client";

import Link from "next/link";
import { History, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { type ToolPrefs, clearRecentTools, readToolPrefs, toolPrefsEvent } from "./tool-prefs";

/** Tools page (F-283): this browser's favourite and recent tools. Device-only; renders nothing on the server. */
export function MyTools({
  tools,
  strings,
}: {
  tools: { id: string; name: string; href: string }[];
  strings: { favourites: string; recent: string; clear: string };
}) {
  const [prefs, setPrefs] = useState<ToolPrefs>({ favourites: [], recent: [] });
  useEffect(() => {
    const load = () => setPrefs(readToolPrefs());
    load();
    window.addEventListener(toolPrefsEvent, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(toolPrefsEvent, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  const byId = new Map(tools.map((t) => [t.id, t]));
  const pick = (ids: string[]) => ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const favourites = pick(prefs.favourites);
  const recent = pick(prefs.recent);
  if (favourites.length === 0 && recent.length === 0) return null;
  const row = (list: typeof tools, testId: string) => (
    <ul className="flex flex-wrap gap-2" data-testid={testId}>
      {list.map((tool) => (
        <li key={tool.id}>
          <Link
            href={tool.href}
            prefetch={false}
            className="block rounded-full border bg-card px-3 py-1.5 text-sm hover:border-primary"
          >
            {tool.name}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mb-8 flex flex-col gap-4" data-testid="my-tools">
      {favourites.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Star className="size-4" aria-hidden="true" />
            {strings.favourites}
          </p>
          {row(favourites, "favourite-tools")}
        </div>
      )}
      {recent.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <History className="size-4" aria-hidden="true" />
              {strings.recent}
            </span>
            <button type="button" onClick={clearRecentTools} className="hover:text-foreground">
              {strings.clear}
            </button>
          </div>
          {row(recent, "recent-tools")}
        </div>
      )}
    </div>
  );
}
