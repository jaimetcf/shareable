import type { PageSummary } from "@/lib/page-types";

export type SortKey = "date" | "name";
export type SortOrder = "asc" | "desc";

export type Sort = { key: SortKey; order: SortOrder };

/** The dashboard's order before the user picks one: newest first. */
export const DEFAULT_SORT: Sort = Object.freeze({ key: "date", order: "desc" });

/** Turns a sort choice into the text saved in the browser. */
export function serializeSort(sort: Sort) {
  return JSON.stringify({ key: sort.key, order: sort.order });
}

/**
 * Reads a sort choice saved by serializeSort. Anything missing, damaged or
 * from an older version of the app gives the default, newest first.
 */
export function parseSort(saved: string | null): Sort {
  if (!saved) return DEFAULT_SORT;
  try {
    const value: unknown = JSON.parse(saved);
    if (typeof value !== "object" || value === null) return DEFAULT_SORT;
    const { key, order } = value as Record<string, unknown>;
    if ((key === "date" || key === "name") && (order === "asc" || order === "desc")) {
      return { key, order };
    }
  } catch {
    // Not JSON.
  }
  return DEFAULT_SORT;
}

// Ignores case and accents ("Report" next to "report"), and compares numbers
// by value, so "page-2.html" comes before "page-10.html".
const fileNameCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function byDate(a: PageSummary, b: PageSummary) {
  // ISO 8601 timestamps in UTC sort correctly as plain strings.
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
}

function byName(a: PageSummary, b: PageSummary) {
  return fileNameCollator.compare(a.fileName, b.fileName);
}

/**
 * Returns a sorted copy of `pages`; the original array is left as it was.
 * Ties are broken by the other key (in the same order), then by id, so the
 * result never depends on the order the pages arrived in.
 */
export function sortPages(pages: PageSummary[], key: SortKey, order: SortOrder) {
  const [first, second] = key === "date" ? [byDate, byName] : [byName, byDate];
  const direction = order === "asc" ? 1 : -1;
  return [...pages].sort(
    (a, b) =>
      direction * (first(a, b) || second(a, b)) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
