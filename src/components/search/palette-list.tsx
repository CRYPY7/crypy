"use client";

import { ArrowRight, BookOpen, Clock, FileText, Hash, Search, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { PaletteGroup, PaletteItem } from "@/lib/search/palette";
import { cn } from "@/lib/utils";
import type { PaletteStrings } from "./palette-store";

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);

const short = (value: string) => (value.length > 26 ? `${value.slice(0, 12)}…${value.slice(-8)}` : value);

/**
 * The grouped suggestions under a search box (Go to, Tools, Learn, Recent searches): a listbox the input controls
 * (combobox pattern). The input keeps focus; arrow keys move `activeId`, which the input names in
 * aria-activedescendant.
 */
export function PaletteList({
  id,
  groups,
  query,
  activeId,
  strings,
  icons,
  onPick,
  onActive,
  onClearRecent,
  className,
}: {
  id: string;
  groups: PaletteGroup[];
  query: string;
  activeId: string | null;
  strings: PaletteStrings;
  icons: Record<string, ReactNode>;
  onPick: (item: PaletteItem) => void;
  onActive: (itemId: string) => void;
  onClearRecent: () => void;
  className?: string;
}) {
  const optionId = (item: PaletteItem) => `${id}-${item.id}`;
  if (groups.length === 0) {
    if (!query.trim()) return null;
    return (
      <div className={cn("p-4 text-start text-sm text-muted-foreground", className)} role="status">
        <Search className="mb-2 size-5" aria-hidden="true" />
        {fill(strings.empty, { query: query.trim().slice(0, 60) })}
      </div>
    );
  }
  return (
    <div className={cn("py-2 text-start text-sm", className)}>
      <ul role="listbox" id={id} aria-label={strings.listLabel} className="flex flex-col gap-2">
        {groups.map((group) => (
          <li key={group.key} role="presentation" className="px-2">
            <div className="flex items-center justify-between gap-2 px-2 pb-1" role="presentation">
              <span
                id={`${id}-${group.key}`}
                className="text-xs font-semibold tracking-wider text-muted-foreground uppercase"
              >
                {strings.groups[group.key]}
              </span>
              {group.key === "recent" && (
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={onClearRecent}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  {strings.clearRecent}
                </button>
              )}
            </div>
            <ul role="group" aria-labelledby={`${id}-${group.key}`}>
              {group.items.map((item) => {
                const active = optionId(item) === activeId;
                return (
                  <li
                    key={item.id}
                    id={optionId(item)}
                    role="option"
                    aria-selected={active}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => !active && onActive(optionId(item))}
                    onClick={() => onPick(item)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2",
                      active ? "bg-muted" : "hover:bg-muted",
                    )}
                    data-testid={`palette-${item.type}`}
                  >
                    <ItemBody item={item} strings={strings} icons={icons} />
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemBody({
  item,
  strings,
  icons,
}: {
  item: PaletteItem;
  strings: PaletteStrings;
  icons: Record<string, ReactNode>;
}) {
  const box = "flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary";
  if (item.type === "entity") {
    const Icon = item.kind === "tx" ? Hash : Wallet;
    return (
      <>
        <span className={box}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">
          {strings.open[item.kind]}{" "}
          <span className="technical" dir="ltr">
            {short(item.value)}
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
      </>
    );
  }
  if (item.type === "tool") {
    const t = item.tool;
    return (
      <>
        <span className={box}>{icons[t.id] ?? <FileText className="size-4" aria-hidden="true" />}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-medium">
            <span className="truncate">{t.name}</span>
            {t.status !== "live" && (
              <span className="rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground">
                {t.statusLabel}
              </span>
            )}
          </span>
          <span className="truncate text-xs text-muted-foreground">{t.question}</span>
        </span>
      </>
    );
  }
  if (item.type === "guide") {
    return (
      <>
        <span className={box}>
          <BookOpen className="size-4" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{item.guide.title}</span>
          <span className="truncate text-xs text-muted-foreground">{item.guide.summary}</span>
        </span>
      </>
    );
  }
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
        <Clock className="size-4" aria-hidden="true" />
      </span>
      <span className="technical min-w-0 flex-1 truncate" dir="auto">
        {item.value}
      </span>
    </>
  );
}
