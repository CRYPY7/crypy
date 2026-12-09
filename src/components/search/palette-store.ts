"use client";

import { type ReactNode, useCallback, useSyncExternalStore } from "react";
import type { PaletteGuide, PaletteTool } from "@/lib/search/palette";

export interface PaletteStrings {
  groups: Record<"goTo" | "tools" | "learn" | "recent", string>;
  /** Followed by the address, name or hash. */
  open: Record<"address" | "name" | "tx", string>;
  clearRecent: string;
  /** Contains {query}. */
  empty: string;
  listLabel: string;
}

export interface PaletteData {
  tools: PaletteTool[];
  guides: PaletteGuide[];
  icons: Record<string, ReactNode>;
  strings: PaletteStrings;
}

/**
 * The search palette's data (tools, Learn guides, texts) is sent once with the page for the Ctrl/⌘+K dialog
 * (ToolsDialogLoader). It is shared here, so the header search doesn't send the same list a second time.
 */
let current: PaletteData | null = null;
const listeners = new Set<() => void>();

export function setPaletteData(data: PaletteData): void {
  if (current === data) return;
  current = data;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePaletteData(): PaletteData | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

// ---- Recent searches, shared by every search box on the page ----------------------------------------------------

const RECENT_EVENT = "crypy:recent-searches";
const KEY = "crypy:recent-searches";
let cachedRaw: string | null | undefined;
let cachedList: string[] = [];

function readList(): string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw === cachedRaw) return cachedList;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedList = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").slice(0, 6) : [];
  } catch {
    cachedList = [];
  }
  return cachedList;
}

const EMPTY: string[] = [];

/** This browser's recent searches (never sent anywhere), with add and clear. */
export function useRecentSearches(): { recent: string[]; add: (value: string) => void; clear: () => void } {
  const recent = useSyncExternalStore(
    (listener) => {
      window.addEventListener(RECENT_EVENT, listener);
      window.addEventListener("storage", listener);
      return () => {
        window.removeEventListener(RECENT_EVENT, listener);
        window.removeEventListener("storage", listener);
      };
    },
    readList,
    () => EMPTY,
  );
  const write = useCallback((list: string[]) => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 6)));
    } catch {
      // Private mode or storage full: recent searches are only a convenience.
    }
    window.dispatchEvent(new Event(RECENT_EVENT));
  }, []);
  const add = useCallback(
    (value: string) => {
      const v = value.trim();
      if (!v || v.length > 200) return;
      write([v, ...readList().filter((x) => x.toLowerCase() !== v.toLowerCase())]);
    },
    [write],
  );
  const clear = useCallback(() => write([]), [write]);
  return { recent, add, clear };
}
