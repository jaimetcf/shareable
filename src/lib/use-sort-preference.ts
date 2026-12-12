"use client";

import { useSyncExternalStore } from "react";

import { DEFAULT_SORT, parseSort, serializeSort, type Sort } from "@/lib/sort-pages";

/** Where the dashboard's sort choice is saved, in the browser's localStorage. */
export const SORT_STORAGE_KEY = "shareable.pageSort";

const listeners = new Set<() => void>();

// Used instead of localStorage when the browser won't save there (some
// private-browsing modes), so sorting still works until the page is reloaded.
let unsavedChoice: string | null = null;

function readSaved(): string | null {
  if (unsavedChoice !== null) return unsavedChoice;
  try {
    return window.localStorage.getItem(SORT_STORAGE_KEY);
  } catch {
    return null;
  }
}

// useSyncExternalStore needs the same object back while nothing changed.
let lastSaved: string | null | undefined;
let lastSort: Sort = DEFAULT_SORT;

function getSnapshot(): Sort {
  const saved = readSaved();
  if (saved !== lastSaved) {
    lastSaved = saved;
    lastSort = parseSort(saved);
  }
  return lastSort;
}

// The server can't see the browser's storage, so it renders the default.
// React then switches to the saved choice right after hydrating.
function getServerSnapshot(): Sort {
  return DEFAULT_SORT;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab of the app changed the choice (or the storage was cleared).
  const onStorage = (event: StorageEvent) => {
    if (event.key === SORT_STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function saveSort(sort: Sort) {
  const value = serializeSort(sort);
  try {
    window.localStorage.setItem(SORT_STORAGE_KEY, value);
    unsavedChoice = null;
  } catch {
    unsavedChoice = value;
  }
  for (const listener of listeners) listener();
}

/**
 * The dashboard's sort choice, remembered in this browser: it survives
 * reloads and signing out and back in, and is shared by the app's tabs.
 */
export function useSortPreference(): [Sort, (sort: Sort) => void] {
  const sort = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [sort, saveSort];
}
