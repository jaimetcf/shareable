import { describe, expect, it } from "vitest";

import type { PageSummary } from "@/lib/page-types";
import { findMatches, searchPages } from "@/lib/search-pages";

function page(fileName: string, id = fileName): PageSummary {
  return {
    id,
    fileName,
    keypass: "open sesame",
    createdAt: "2026-03-01T09:00:00.000Z",
    createdLabel: "Mar 1, 2026, 9:00 AM UTC",
  };
}

/** The names of the pages found among `fileNames`. */
const search = (fileNames: string[], text: string) =>
  searchPages(fileNames.map((name) => page(name)), text).map((p) => p.fileName);

const FILES = ["sales-report.html", "notes.md", "Report 2026.html", "index.htm"];

describe("searchPages", () => {
  it.each([
    ["the start", "note", ["notes.md"]],
    ["the middle", "port", ["sales-report.html", "Report 2026.html"]],
    ["the end, including the extension", ".md", ["notes.md"]],
    ["the whole name", "index.htm", ["index.htm"]],
  ])("finds text at %s of the file name", (_where, text, expected) => {
    expect(search(FILES, text)).toEqual(expected);
  });

  it("finds nothing when no file name contains the text", () => {
    expect(search(FILES, "budget")).toEqual([]);
  });

  it("needs the characters together and in order", () => {
    expect(search(FILES, "report sales")).toEqual([]);
    expect(search(FILES, "nts")).toEqual([]);
  });

  it("ignores upper and lower case, both ways", () => {
    expect(search(FILES, "REPORT")).toEqual(["sales-report.html", "Report 2026.html"]);
    expect(search(["README.MD"], "readme")).toEqual(["README.MD"]);
  });

  it("ignores accents, both ways", () => {
    expect(search(["relatório.html"], "relatorio")).toEqual(["relatório.html"]);
    expect(search(["relatorio.html"], "relatório")).toEqual(["relatorio.html"]);
  });

  it("matches accented names however the accents are stored", () => {
    const split = "relatório.html".normalize("NFD");
    expect(search([split], "relatório".normalize("NFC"))).toEqual([split]);
  });

  it("ignores spaces around the text", () => {
    expect(search(FILES, "  notes ")).toEqual(["notes.md"]);
    expect(search(FILES, "report 2026")).toEqual(["Report 2026.html"]);
  });

  it.each([
    ["no text", ""],
    ["only spaces", "   "],
  ])("keeps every page with %s", (_label, text) => {
    expect(search(FILES, text)).toEqual(FILES);
  });

  it("treats special characters as plain text", () => {
    expect(search(["a+b (1).html", "aab1.html"], "a+b (1)")).toEqual(["a+b (1).html"]);
    expect(search(FILES, ".*")).toEqual([]);
  });

  it("looks only at the file name", () => {
    expect(search(FILES, "sesame")).toEqual([]);
    expect(search(FILES, "Mar 1")).toEqual([]);
  });

  it("keeps every page with the same matching name", () => {
    const pages = [page("a.html", "1"), page("b.html", "2"), page("a.html", "3")];
    expect(searchPages(pages, "a.h").map((p) => p.id)).toEqual(["1", "3"]);
  });

  describe("by sound", () => {
    it.each([
      ["fone", "phone-list.html"],
      ["phone", "fone-list.html"],
      ["nolej", "Knowledge Base.md"],
      ["kustomer", "big_customer.html"],
      ["riport", "TeamReport.html"],
      ["ifone", "iPhone.html"],
      ["rilatorio", "Relatório.html"],
    ])("%s finds %s", (text, fileName) => {
      expect(search([fileName, "zebra.html"], text)).toEqual([fileName]);
    });

    it("finds both the same text and the same sound, in the order given", () => {
      expect(search(["fone.html", "notes.md", "phone.html"], "phone")).toEqual([
        "fone.html",
        "phone.html",
      ]);
    });

    it("needs several words together and in order", () => {
      const files = ["sales-report.html", "report-sales.html", "sales-team-report.html"];
      expect(search(files, "sails riport")).toEqual(["sales-report.html"]);
    });

    it("compares numbers and the extension as they are", () => {
      const files = ["phone-2025.html", "phone-2026.html", "phone-2026.md"];
      expect(search(files, "fone 2026")).toEqual(["phone-2026.html", "phone-2026.md"]);
      expect(search(files, "fone-2026.md")).toEqual(["phone-2026.md"]);
      expect(search(files, "hotmail")).toEqual([]);
    });

    it("finds a longer word from its start once enough is typed", () => {
      expect(search(["phonetic.html"], "fonet")).toEqual(["phonetic.html"]);
      expect(search(["finance.html"], "fone")).toEqual([]);
    });

    it("doesn't compare very short words by sound", () => {
      expect(search(["new.html", "knee.html"], "no")).toEqual([]);
    });

    it("doesn't find words that sound different", () => {
      expect(search(["todo.html", "date.html", "bone.html"], "data")).toEqual([]);
      expect(search(["todo.html", "date.html", "bone.html"], "fone")).toEqual([]);
    });
  });

  it("leaves the original list as it was, and handles an empty one", () => {
    const pages = [page("a.html"), page("b.html")];
    searchPages(pages, "b.");
    expect(pages.map((p) => p.fileName)).toEqual(["a.html", "b.html"]);
    expect(searchPages([], "a")).toEqual([]);
  });
});

describe("findMatches", () => {
  /** The file name with [brackets] around each match. */
  function marked(fileName: string, text: string) {
    let result = "";
    let position = 0;
    for (const { start, end } of findMatches(fileName, text)) {
      result += `${fileName.slice(position, start)}[${fileName.slice(start, end)}]`;
      position = end;
    }
    return result + fileName.slice(position);
  }

  it.each([
    ["only the text typed", "sales-report.html", "port", "sales-re[port].html"],
    ["the original capitals", "Team-REPORT.html", "report", "Team-[REPORT].html"],
    ["every occurrence", "report-old-report.md", "report", "[report]-old-[report].md"],
    ["occurrences side by side", "banana.md", "an", "b[an][an]a.md"],
    ["the extension", "notes.md", ".md", "notes[.md]"],
    ["the whole word for a sound match", "phone-list.html", "fone", "[phone]-list.html"],
    ["the whole word when only its start was typed", "phonetic.md", "fonet", "[phonetic].md"],
    ["one part of joined words", "TeamReport.html", "riport", "Team[Report].html"],
    ["several words as one match", "my-sales-report.md", "sails riport", "my-[sales-report].md"],
    ["only the digits typed", "phone-2026.html", "fone 20", "[phone-20]26.html"],
    ["text and sound matches together", "fone-phone.md", "phone", "[fone]-[phone].md"],
    ["no more than the text in a longer word", "reporters.md", "report", "[report]ers.md"],
    ["accented letters", "Relatório.html", "torio", "Rela[tório].html"],
    ["text after a character that takes two places", "😀-notes.md", "notes", "😀-[notes].md"],
  ])("marks %s", (_what, fileName, text, expected) => {
    expect(marked(fileName, text)).toBe(expected);
  });

  it("includes accents that are stored separately", () => {
    const split = (text: string) => text.normalize("NFD");
    expect(marked(split("café.html"), "cafe")).toBe(split("[café].html"));
    expect(marked(split("relatório.html"), "rilatorio")).toBe(split("[relatório].html"));
  });

  it.each([
    ["no text", ""],
    ["only spaces", "  "],
    ["text that isn't found", "budget"],
  ])("marks nothing with %s", (_label, text) => {
    expect(findMatches("notes.md", text)).toEqual([]);
  });
});
