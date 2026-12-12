import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, insertPage, insertUser, type TestDb } from "@/test/db";

const state = vi.hoisted(() => ({ testDb: null as TestDb | null }));

vi.mock("@/db", () => ({
  getDb: () => state.testDb!.db,
}));

import {
  getOwnedPage,
  getPageForAccess,
  isHostableFileName,
  isHtmlFileName,
  isMarkdownFileName,
  isPageId,
  listPages,
  normalizeFileName,
  validateHtml,
  validateKeypass,
} from "@/lib/pages";

const MAX_HTML_LENGTH = 1_500_000;

describe("isPageId", () => {
  it.each([
    ["a v4 UUID", "3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b"],
    ["an uppercase UUID", "3F2B8C1E-9D4A-4B6F-8A2E-1C5D7E9F0A3B"],
    ["a v7 UUID", "01890a5d-ac96-774b-bcce-b302099a8057"],
    ["one from crypto.randomUUID()", crypto.randomUUID()],
  ])("accepts %s", (_label, value) => {
    expect(isPageId(value)).toBe(true);
  });

  it.each([
    ["an empty string", ""],
    ["a short id", "abc123"],
    ["a UUID without dashes", "3f2b8c1e9d4a4b6f8a2e1c5d7e9f0a3b"],
    ["a UUID in braces", "{3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b}"],
    ["a UUID with surrounding spaces", " 3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b "],
    ["a UUID with a trailing newline", "3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b\n"],
    ["a non-hex character", "3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3g"],
    ["version 0", "3f2b8c1e-9d4a-0b6f-8a2e-1c5d7e9f0a3b"],
    ["version 9", "3f2b8c1e-9d4a-9b6f-8a2e-1c5d7e9f0a3b"],
    ["the nil UUID", "00000000-0000-0000-0000-000000000000"],
    ["an invalid variant", "3f2b8c1e-9d4a-4b6f-ca2e-1c5d7e9f0a3b"],
    ["a path traversal attempt", "../../etc/passwd"],
    ["a SQL injection attempt", "' OR 1=1 --"],
  ])("rejects %s", (_label, value) => {
    expect(isPageId(value)).toBe(false);
  });
});

describe("normalizeFileName", () => {
  it("keeps a plain file name", () => {
    expect(normalizeFileName("report.html")).toBe("report.html");
  });

  it("strips a POSIX path", () => {
    expect(normalizeFileName("/home/me/site/index.html")).toBe("index.html");
  });

  it("strips a Windows path", () => {
    expect(normalizeFileName("C:\\Users\\me\\index.html")).toBe("index.html");
  });

  it("strips mixed separators", () => {
    expect(normalizeFileName("a/b\\c/page.htm")).toBe("page.htm");
  });

  it("strips path traversal", () => {
    expect(normalizeFileName("../../etc/passwd.html")).toBe("passwd.html");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeFileName("  page.html  ")).toBe("page.html");
  });

  it("returns an empty string for an empty name", () => {
    expect(normalizeFileName("")).toBe("");
  });

  it("returns an empty string when the name ends with a separator", () => {
    expect(normalizeFileName("folder/")).toBe("");
  });

  it("keeps a name of exactly 180 characters", () => {
    const name = `${"a".repeat(175)}.html`;
    expect(normalizeFileName(name)).toBe(name);
  });

  it("cuts names longer than 180 characters", () => {
    const name = `${"a".repeat(200)}.html`;
    const result = normalizeFileName(name);
    expect(result).toHaveLength(180);
    expect(result).toBe("a".repeat(180));
  });

  it("applies the length limit after stripping the path", () => {
    const name = `${"d/".repeat(100)}page.html`;
    expect(normalizeFileName(name)).toBe("page.html");
  });
});

describe("isHtmlFileName", () => {
  it.each(["page.html", "page.htm", "PAGE.HTML", "Page.Htm", "a.b.html"])(
    "accepts %s",
    (name) => {
      expect(isHtmlFileName(name)).toBe(true);
    },
  );

  it.each([
    "",
    "page",
    "page.txt",
    "page.html.exe",
    "page.xhtml.txt",
    "page.htmlx",
    "html",
  ])("rejects %j", (name) => {
    expect(isHtmlFileName(name)).toBe(false);
  });
});

describe("isMarkdownFileName", () => {
  it.each(["notes.md", "README.MD", "a.b.md"])("accepts %s", (name) => {
    expect(isMarkdownFileName(name)).toBe(true);
  });

  it.each(["", "md", "notes.md.exe", "notes.mdx", "page.html"])("rejects %j", (name) => {
    expect(isMarkdownFileName(name)).toBe(false);
  });
});

describe("isHostableFileName", () => {
  it.each(["page.html", "page.htm", "notes.md"])("accepts %s", (name) => {
    expect(isHostableFileName(name)).toBe(true);
  });

  it.each(["", "notes.txt", "notes.md.exe"])("rejects %j", (name) => {
    expect(isHostableFileName(name)).toBe(false);
  });
});

describe("validateHtml", () => {
  it("accepts ordinary HTML", () => {
    expect(validateHtml("<!DOCTYPE html><h1>Hi</h1>")).toBeNull();
  });

  it("rejects an empty string", () => {
    expect(validateHtml("")).toBe("That file is empty.");
  });

  it("rejects whitespace only", () => {
    expect(validateHtml(" \n\t ")).toBe("That file is empty.");
  });

  it("rejects null bytes", () => {
    expect(validateHtml("<p>a\0b</p>")).toBe(
      "That file contains characters that cannot be stored.",
    );
  });

  it("accepts exactly the maximum length", () => {
    expect(validateHtml("x".repeat(MAX_HTML_LENGTH))).toBeNull();
  });

  it("rejects one character over the maximum length", () => {
    expect(validateHtml("x".repeat(MAX_HTML_LENGTH + 1))).toBe(
      "File is too large (max 1.5 MB).",
    );
  });

  it("checks for null bytes before size", () => {
    expect(validateHtml(`\0${"x".repeat(MAX_HTML_LENGTH)}`)).toBe(
      "That file contains characters that cannot be stored.",
    );
  });
});

describe("validateKeypass", () => {
  it("accepts 4 characters", () => {
    expect(validateKeypass("abcd")).toBeNull();
  });

  it("accepts 200 characters", () => {
    expect(validateKeypass("k".repeat(200))).toBeNull();
  });

  it("rejects 3 characters", () => {
    expect(validateKeypass("abc")).toBe("Keypass must be at least 4 characters.");
  });

  it("rejects an empty keypass", () => {
    expect(validateKeypass("")).toBe("Keypass must be at least 4 characters.");
  });

  it("rejects 201 characters", () => {
    expect(validateKeypass("k".repeat(201))).toBe(
      "Keypass must be 200 characters or fewer.",
    );
  });

  it("measures length after trimming", () => {
    expect(validateKeypass("  abc  ")).toBe(
      "Keypass must be at least 4 characters.",
    );
    expect(validateKeypass(`  ${"k".repeat(200)}  `)).toBeNull();
  });
});

describe("database queries", () => {
  beforeAll(async () => {
    state.testDb = await createTestDb();
  });

  afterAll(async () => {
    await state.testDb?.close();
  });

  beforeEach(async () => {
    await state.testDb!.reset();
    await insertUser(state.testDb!.db, { id: "alice" });
    await insertUser(state.testDb!.db, { id: "bob" });
  });

  describe("listPages", () => {
    it("returns an empty list for a user with no pages", async () => {
      expect(await listPages("alice")).toEqual([]);
    });

    it("returns only the user's own pages, newest first", async () => {
      const db = state.testDb!.db;
      const older = await insertPage(db, {
        userId: "alice",
        fileName: "older.html",
        keypass: "older-pass",
        createdAt: new Date("2026-03-01T09:30:00Z"),
      });
      const newer = await insertPage(db, {
        userId: "alice",
        fileName: "newer.html",
        keypass: "newer-pass",
        createdAt: new Date("2026-03-02T14:05:00Z"),
      });
      await insertPage(db, { userId: "bob", fileName: "bob.html" });

      expect(await listPages("alice")).toEqual([
        {
          id: newer.id,
          fileName: "newer.html",
          keypass: "newer-pass",
          createdAt: "2026-03-02T14:05:00.000Z",
          createdLabel: "Mar 2, 2026, 2:05 PM UTC",
        },
        {
          id: older.id,
          fileName: "older.html",
          keypass: "older-pass",
          createdAt: "2026-03-01T09:30:00.000Z",
          createdLabel: "Mar 1, 2026, 9:30 AM UTC",
        },
      ]);
    });

    it("gives the exact time each page was added, finer than its label", async () => {
      const db = state.testDb!.db;
      await insertPage(db, {
        userId: "alice",
        fileName: "first.html",
        createdAt: new Date("2026-03-02T14:05:10.250Z"),
      });
      await insertPage(db, {
        userId: "alice",
        fileName: "second.html",
        createdAt: new Date("2026-03-02T14:05:40.500Z"),
      });

      const [second, first] = await listPages("alice");
      // Same minute, so the labels match, but the timestamps still tell them apart.
      expect(first.createdLabel).toBe(second.createdLabel);
      expect(first.createdAt).toBe("2026-03-02T14:05:10.250Z");
      expect(second.createdAt).toBe("2026-03-02T14:05:40.500Z");
    });

    it("does not return the HTML", async () => {
      await insertPage(state.testDb!.db, { userId: "alice" });
      const [page] = await listPages("alice");
      expect(page).not.toHaveProperty("html");
    });
  });

  describe("getOwnedPage", () => {
    it("returns the page id when the user owns it", async () => {
      const page = await insertPage(state.testDb!.db, { userId: "alice" });
      expect(await getOwnedPage("alice", page.id)).toEqual({ id: page.id });
    });

    it("returns null when another user owns the page", async () => {
      const page = await insertPage(state.testDb!.db, { userId: "bob" });
      expect(await getOwnedPage("alice", page.id)).toBeNull();
    });

    it("returns null when the page does not exist", async () => {
      expect(await getOwnedPage("alice", crypto.randomUUID())).toBeNull();
    });
  });

  describe("getPageForAccess", () => {
    it("returns the fields needed to unlock and serve the page", async () => {
      const page = await insertPage(state.testDb!.db, {
        userId: "alice",
        fileName: "doc.html",
        html: "<p>secret</p>",
        keypass: "pass1234",
      });

      expect(await getPageForAccess(page.id)).toEqual({
        id: page.id,
        fileName: "doc.html",
        html: "<p>secret</p>",
        keypass: "pass1234",
      });
    });

    it("works for any owner, since visitors are not signed in", async () => {
      const page = await insertPage(state.testDb!.db, { userId: "bob" });
      expect(await getPageForAccess(page.id)).not.toBeNull();
    });

    it("returns null when the page does not exist", async () => {
      expect(await getPageForAccess(crypto.randomUUID())).toBeNull();
    });
  });
});
