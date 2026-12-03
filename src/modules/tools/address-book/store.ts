"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ADDRESS_BOOK_KEY, type Book, emptyBook, parseBook, serializeBook } from "./book";

/**
 * The address book as a small external store over localStorage, shared by the Address Book tool and the labels shown
 * on address pages (F-014). All tabs stay in step; in private mode the book is kept for the visit only. Never sent.
 */
const listeners = new Set<() => void>();
let memoryCopy: string | null = null;

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(ADDRESS_BOOK_KEY) ?? memoryCopy;
  } catch {
    return memoryCopy;
  }
}

export function writeSaved(book: Book) {
  memoryCopy = serializeBook(book);
  try {
    window.localStorage.setItem(ADDRESS_BOOK_KEY, memoryCopy);
  } catch {
    // Storage blocked or full: the in-memory copy keeps this visit working.
  }
  for (const listener of listeners) listener();
}

function subscribeSaved(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === ADDRESS_BOOK_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The saved book; empty during server rendering and before the browser has read it. */
export function useBook(): Book {
  const raw = useSyncExternalStore(subscribeSaved, readSaved, () => undefined);
  return useMemo(() => (raw === undefined ? emptyBook : parseBook(raw)), [raw]);
}
