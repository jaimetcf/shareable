import { describe, expect, it } from "vitest";

import type { PageSummary } from "@/lib/page-types";
import { DEFAULT_SORT, parseSort, serializeSort, sortPages } from "@/lib/sort-pages";

let nextId = 0;

function page(fileName: string, createdAt: string): PageSummary {
  nextId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    fileName,
    keypass: "open sesame",
    createdAt,
    createdLabel: "label not used for sorting",
  };
}

const names = (pages: PageSummary[]) => pages.map((p) => p.fileName);

// Added in this order: banana, apple, cherry.
const banana = page("banana.html", "2026-03-01T09:00:00.000Z");
const apple = page("apple.html", "2026-03-02T09:00:00.000Z");
const cherry = page("cherry.md", "2026-03-03T09:00:00.000Z");
const PAGES = [apple, cherry, banana];

describe("sortPages", () => {
  describe("by date added", () => {
    it("puts the newest first in descending order", () => {
      expect(names(sortPages(PAGES, "date", "desc"))).toEqual([
        "cherry.md",
        "apple.html",
        "banana.html",
      ]);
    });

    it("puts the oldest first in ascending order", () => {
      expect(names(sortPages(PAGES, "date", "asc"))).toEqual([
        "banana.html",
        "apple.html",
        "cherry.md",
      ]);
    });

    it("uses the exact time, down to the millisecond", () => {
      const earlier = page("b.html", "2026-03-02T14:05:10.250Z");
      const later = page("a.html", "2026-03-02T14:05:10.251Z");
      expect(names(sortPages([earlier, later], "date", "desc"))).toEqual(["a.html", "b.html"]);
      expect(names(sortPages([later, earlier], "date", "asc"))).toEqual(["b.html", "a.html"]);
    });

    it("orders pages added at the same moment by file name, in the same direction", () => {
      const at = "2026-03-02T14:05:00.000Z";
      const same = [page("b.html", at), page("a.html", at), page("c.html", at)];
      expect(names(sortPages(same, "date", "asc"))).toEqual(["a.html", "b.html", "c.html"]);
      expect(names(sortPages(same, "date", "desc"))).toEqual(["c.html", "b.html", "a.html"]);
    });
  });

  describe("by file name", () => {
    it("goes from A to Z in ascending order", () => {
      expect(names(sortPages(PAGES, "name", "asc"))).toEqual([
        "apple.html",
        "banana.html",
        "cherry.md",
      ]);
    });

    it("goes from Z to A in descending order", () => {
      expect(names(sortPages(PAGES, "name", "desc"))).toEqual([
        "cherry.md",
        "banana.html",
        "apple.html",
      ]);
    });

    it("ignores upper and lower case", () => {
      const at = "2026-03-01T09:00:00.000Z";
      const mixed = [page("beta.html", at), page("Alpha.html", at), page("GAMMA.html", at)];
      expect(names(sortPages(mixed, "name", "asc"))).toEqual([
        "Alpha.html",
        "beta.html",
        "GAMMA.html",
      ]);
    });

    it("compares numbers by value, so page-2 comes before page-10", () => {
      const at = "2026-03-01T09:00:00.000Z";
      const numbered = [page("page-10.html", at), page("page-2.html", at), page("page-1.html", at)];
      expect(names(sortPages(numbered, "name", "asc"))).toEqual([
        "page-1.html",
        "page-2.html",
        "page-10.html",
      ]);
    });

    it("orders pages with the same name by date added, in the same direction", () => {
      const older = page("report.html", "2026-03-01T09:00:00.000Z");
      const newer = page("report.html", "2026-03-02T09:00:00.000Z");
      expect(sortPages([newer, older], "name", "asc")).toEqual([older, newer]);
      expect(sortPages([older, newer], "name", "desc")).toEqual([newer, older]);
    });
  });

  it("gives the same result whatever order the pages arrive in", () => {
    const at = "2026-03-01T09:00:00.000Z";
    const twins = [page("same.html", at), page("same.html", at)];
    expect(sortPages(twins, "name", "asc")).toEqual(sortPages(twins.toReversed(), "name", "asc"));
    expect(sortPages(twins, "date", "desc")).toEqual(sortPages(twins.toReversed(), "date", "desc"));
  });

  it("returns a new array and leaves the original as it was", () => {
    const original = [...PAGES];
    const sorted = sortPages(PAGES, "name", "asc");
    expect(sorted).not.toBe(PAGES);
    expect(PAGES).toEqual(original);
  });

  it("handles an empty list and a single page", () => {
    expect(sortPages([], "date", "desc")).toEqual([]);
    expect(sortPages([apple], "name", "asc")).toEqual([apple]);
  });

  it("defaults to newest first", () => {
    expect(DEFAULT_SORT).toEqual({ key: "date", order: "desc" });
  });
});

describe("saving the sort choice", () => {
  it("reads back every choice it saved", () => {
    for (const key of ["date", "name"] as const) {
      for (const order of ["asc", "desc"] as const) {
        expect(parseSort(serializeSort({ key, order }))).toEqual({ key, order });
      }
    }
  });

  it("saves only the sort and the order", () => {
    const extra = { key: "name", order: "asc", other: 1 } as unknown as Parameters<typeof serializeSort>[0];
    expect(JSON.parse(serializeSort(extra))).toEqual({ key: "name", order: "asc" });
  });

  it.each([
    ["nothing saved", null],
    ["an empty string", ""],
    ["text that isn't JSON", "{not json"],
    ["JSON that isn't an object", "42"],
    ["null", "null"],
    ["an unknown sort", JSON.stringify({ key: "size", order: "asc" })],
    ["an unknown order", JSON.stringify({ key: "name", order: "up" })],
    ["a missing order", JSON.stringify({ key: "name" })],
    ["values of the wrong type", JSON.stringify({ key: 1, order: true })],
  ])("gives the default, newest first, for %s", (_label, saved) => {
    expect(parseSort(saved)).toEqual(DEFAULT_SORT);
  });
});
