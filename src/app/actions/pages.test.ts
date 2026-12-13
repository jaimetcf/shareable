import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hostedPage } from "@/db/schema";
import { createTestDb, insertPage, insertUser, type TestDb } from "@/test/db";
import {
  RedirectError,
  createCookieJar,
  type CookieJar,
} from "@/test/next-mocks";

const state = vi.hoisted(() => ({
  testDb: null as TestDb | null,
  jar: null as CookieJar | null,
  ip: "203.0.113.1",
}));

vi.mock("@/db", () => ({ getDb: () => state.testDb!.db }));
vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => state.jar),
  headers: vi.fn(async () => new Headers({ "x-forwarded-for": state.ip })),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async () =>
  (await import("@/test/next-mocks")).navigationMock(),
);

import {
  deletePage,
  unlockPage,
  updateKeypass,
  uploadPage,
} from "@/app/actions/pages";
import { PAGE_ACCESS_COOKIE, verifyPageAccess } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { revalidatePath } from "next/cache";

const ALICE = { id: "alice", name: "Alice", email: "alice@example.com" };
const BOB = { id: "bob", name: "Bob", email: "bob@example.com" };

function signInAs(user: typeof ALICE | null) {
  vi.mocked(getCurrentUser).mockResolvedValue(user);
}

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function allPages() {
  return state.testDb!.db.select().from(hostedPage);
}

async function findPage(id: string) {
  const [row] = await state.testDb!.db
    .select()
    .from(hostedPage)
    .where(eq(hostedPage.id, id));
  return row;
}

beforeAll(async () => {
  state.testDb = await createTestDb();
});

afterAll(async () => {
  await state.testDb?.close();
});

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
  state.jar = createCookieJar();
  state.ip = "203.0.113.1";
  vi.mocked(revalidatePath).mockClear();
  await state.testDb!.reset();
  await insertUser(state.testDb!.db, ALICE);
  await insertUser(state.testDb!.db, BOB);
  signInAs(ALICE);
});

describe("uploadPage", () => {
  const valid = {
    fileName: "report.html",
    html: "<h1>Report</h1>",
    keypass: "open sesame",
  };

  it("redirects to sign-in when not signed in, and stores nothing", async () => {
    signInAs(null);
    await expect(uploadPage(undefined, form(valid))).rejects.toThrow(
      new RedirectError("/sign-in"),
    );
    expect(await allPages()).toHaveLength(0);
  });

  it("stores the page for the signed-in user", async () => {
    const result = await uploadPage(undefined, form(valid));

    expect(result).toEqual({ ok: true });
    const pages = await allPages();
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      userId: "alice",
      fileName: "report.html",
      html: "<h1>Report</h1>",
      keypass: "open sesame",
    });
    expect(pages[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("stores Markdown source unchanged", async () => {
    const source = "# Notes\n\n- *one*\n- <b>two</b>\n";
    const result = await uploadPage(
      undefined,
      form({ ...valid, fileName: "notes.md", html: source }),
    );

    expect(result).toEqual({ ok: true });
    expect((await allPages())[0]).toMatchObject({ fileName: "notes.md", html: source });
  });

  it("strips any path from the file name", async () => {
    await uploadPage(
      undefined,
      form({ ...valid, fileName: "C:\\Users\\me\\report.html" }),
    );
    expect((await allPages())[0].fileName).toBe("report.html");
  });

  it("trims the keypass before storing it", async () => {
    await uploadPage(undefined, form({ ...valid, keypass: "  open sesame  " }));
    expect((await allPages())[0].keypass).toBe("open sesame");
  });

  it.each([
    ["a missing file name", { fileName: undefined }, "Choose an .html or .md file."],
    ["an empty file name", { fileName: "" }, "Choose an .html or .md file."],
    ["a file that is not HTML or Markdown", { fileName: "notes.txt" }, "Choose an .html or .md file."],
    ["empty HTML", { html: "   " }, "That file is empty."],
    [
      "HTML with null bytes",
      { html: "<p>\0</p>" },
      "That file contains characters that cannot be stored.",
    ],
    [
      "HTML over 1.5 MB",
      { html: "x".repeat(1_500_001) },
      "File is too large (max 1.5 MB).",
    ],
    [
      "a short keypass",
      { keypass: "abc" },
      "Keypass must be at least 4 characters.",
    ],
    [
      "a missing keypass",
      { keypass: undefined },
      "Keypass must be at least 4 characters.",
    ],
    [
      "a keypass over 200 characters",
      { keypass: "k".repeat(201) },
      "Keypass must be 200 characters or fewer.",
    ],
  ])("rejects %s", async (_label, override, error) => {
    const fields: Record<string, string> = { ...valid };
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) delete fields[key];
      else fields[key] = value;
    }

    expect(await uploadPage(undefined, form(fields))).toEqual({ error });
    expect(await allPages()).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deletePage", () => {
  it("redirects to sign-in when not signed in, and deletes nothing", async () => {
    const page = await insertPage(state.testDb!.db, { userId: "alice" });
    signInAs(null);

    await expect(deletePage(page.id)).rejects.toThrow(
      new RedirectError("/sign-in"),
    );
    expect(await findPage(page.id)).toBeDefined();
  });

  it("deletes the user's own page", async () => {
    const page = await insertPage(state.testDb!.db, { userId: "alice" });

    expect(await deletePage(page.id)).toEqual({ ok: true });
    expect(await findPage(page.id)).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("does not delete another user's page", async () => {
    const page = await insertPage(state.testDb!.db, { userId: "bob" });

    expect(await deletePage(page.id)).toEqual({
      error: "That page was not found.",
    });
    expect(await findPage(page.id)).toBeDefined();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a page that does not exist", async () => {
    expect(await deletePage(crypto.randomUUID())).toEqual({
      error: "That page was not found.",
    });
  });

  it("rejects an id that is not a UUID", async () => {
    expect(await deletePage("not-a-uuid")).toEqual({
      error: "That page was not found.",
    });
  });

  it("leaves the user's other pages alone", async () => {
    const db = state.testDb!.db;
    const target = await insertPage(db, { userId: "alice" });
    const other = await insertPage(db, { userId: "alice" });

    await deletePage(target.id);
    expect(await findPage(other.id)).toBeDefined();
  });
});

describe("updateKeypass", () => {
  it("redirects to sign-in when not signed in, and changes nothing", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "old-pass",
    });
    signInAs(null);

    await expect(updateKeypass(page.id, "new-pass")).rejects.toThrow(
      new RedirectError("/sign-in"),
    );
    expect((await findPage(page.id)).keypass).toBe("old-pass");
  });

  it("updates the keypass of the user's own page", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "old-pass",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });

    expect(await updateKeypass(page.id, "  new-pass  ")).toEqual({ ok: true });

    const after = await findPage(page.id);
    expect(after.keypass).toBe("new-pass");
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      new Date("2026-01-01T00:00:00Z").getTime(),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("does not update another user's page", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "bob",
      keypass: "bobs-pass",
    });

    expect(await updateKeypass(page.id, "hijacked")).toEqual({
      error: "That page was not found.",
    });
    expect((await findPage(page.id)).keypass).toBe("bobs-pass");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a page that does not exist", async () => {
    expect(await updateKeypass(crypto.randomUUID(), "new-pass")).toEqual({
      error: "That page was not found.",
    });
  });

  it("rejects an id that is not a UUID", async () => {
    expect(await updateKeypass("not-a-uuid", "new-pass")).toEqual({
      error: "That page was not found.",
    });
  });

  it.each([
    ["too short", "abc", "Keypass must be at least 4 characters."],
    ["only spaces", "      ", "Keypass must be at least 4 characters."],
    ["too long", "k".repeat(201), "Keypass must be 200 characters or fewer."],
  ])("rejects a keypass that is %s", async (_label, keypass, error) => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "old-pass",
    });

    expect(await updateKeypass(page.id, keypass)).toEqual({ error });
    expect((await findPage(page.id)).keypass).toBe("old-pass");
  });
});

describe("unlockPage", () => {
  /**
   * unlockPage waits 400 ms after a failed attempt to slow down guessing.
   * Run that one timer immediately (and record it) so tests stay fast, while
   * leaving every other timer, such as PGlite's, untouched.
   */
  function skipFailureDelay() {
    const realSetTimeout = globalThis.setTimeout;
    return vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation(((callback: () => void, delay?: number) => {
        if (delay === 400) {
          callback();
          return 0 as unknown as NodeJS.Timeout;
        }
        return realSetTimeout(callback, delay);
      }) as typeof setTimeout);
  }

  it("does not require the visitor to be signed in", async () => {
    signInAs(null);
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    await expect(
      unlockPage(undefined, form({ pageId: page.id, keypass: "open sesame" })),
    ).rejects.toThrow(new RedirectError(`/p/${page.id}/view`));
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it("sets a valid access cookie and redirects to the view", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    await expect(
      unlockPage(undefined, form({ pageId: page.id, keypass: "open sesame" })),
    ).rejects.toThrow(new RedirectError(`/p/${page.id}/view`));

    const token = state.jar!.valueOf(PAGE_ACCESS_COOKIE);
    expect(verifyPageAccess(page.id, token, "open sesame")).toBe(true);
  });

  it("sets the cookie with the expected options", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    await unlockPage(
      undefined,
      form({ pageId: page.id, keypass: "open sesame" }),
    ).catch(() => {});

    expect(state.jar!.optionsFor(PAGE_ACCESS_COOKIE)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: `/p/${page.id}`,
      maxAge: 60 * 60 * 12,
    });
  });

  it("marks the cookie secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    await unlockPage(
      undefined,
      form({ pageId: page.id, keypass: "open sesame" }),
    ).catch(() => {});

    expect(state.jar!.optionsFor(PAGE_ACCESS_COOKIE)).toMatchObject({
      secure: true,
    });
  });

  it("trims the keypass the visitor typed", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    await expect(
      unlockPage(undefined, form({ pageId: page.id, keypass: "  open sesame  " })),
    ).rejects.toThrow(RedirectError);
  });

  it("rejects a wrong keypass after a delay, without setting a cookie", async () => {
    const timer = skipFailureDelay();
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });

    expect(
      await unlockPage(undefined, form({ pageId: page.id, keypass: "wrong" })),
    ).toEqual({ error: "That keypass does not match this page." });
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 400);
    expect(state.jar!.set).not.toHaveBeenCalled();
  });

  it("is case-sensitive", async () => {
    skipFailureDelay();
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "Open Sesame",
    });

    expect(
      await unlockPage(
        undefined,
        form({ pageId: page.id, keypass: "open sesame" }),
      ),
    ).toEqual({ error: "That keypass does not match this page." });
  });

  it("gives the same answer for a missing page as for a wrong keypass", async () => {
    const timer = skipFailureDelay();

    expect(
      await unlockPage(
        undefined,
        form({ pageId: crypto.randomUUID(), keypass: "anything" }),
      ),
    ).toEqual({ error: "That keypass does not match this page." });
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 400);
    expect(state.jar!.set).not.toHaveBeenCalled();
  });

  it.each([
    ["an id that is not a UUID", { pageId: "nope", keypass: "open sesame" }],
    ["a missing id", { keypass: "open sesame" }],
  ])("rejects %s", async (_label, fields) => {
    expect(await unlockPage(undefined, form(fields))).toEqual({
      error: "That page was not found.",
    });
    expect(state.jar!.set).not.toHaveBeenCalled();
  });

  describe("after too many wrong keypasses", () => {
    const REFUSED = { error: "Too many wrong keypasses for this page. Try again in 1 minute." };
    const WRONG = { error: "That keypass does not match this page." };
    let pageId: string;
    const tryKeypass = (keypass: string) => unlockPage(undefined, form({ pageId, keypass }));

    beforeEach(async () => {
      skipFailureDelay();
      pageId = (await insertPage(state.testDb!.db, { userId: "alice" })).id;
      for (let i = 0; i < 5; i += 1) expect(await tryKeypass(`wrong ${i}`)).toEqual(WRONG);
    });

    it("refuses even the right keypass, without setting a cookie", async () => {
      expect(await tryKeypass("open sesame")).toEqual(REFUSED);
      expect(await tryKeypass("wrong")).toEqual(REFUSED);
      expect(state.jar!.set).not.toHaveBeenCalled();
    });

    it("still lets other visitors in, and the same visitor into other pages", async () => {
      const other = await insertPage(state.testDb!.db, { userId: "alice" });
      await expect(
        unlockPage(undefined, form({ pageId: other.id, keypass: "open sesame" })),
      ).rejects.toThrow(RedirectError);

      state.ip = "203.0.113.2";
      await expect(tryKeypass("open sesame")).rejects.toThrow(RedirectError);
    });

    it("accepts tries again once the owner sets a new keypass", async () => {
      expect(await updateKeypass(pageId, "brand new")).toEqual({ ok: true });
      await expect(tryKeypass("brand new")).rejects.toThrow(RedirectError);
    });

    it("stays in force when the keypass change is rejected", async () => {
      await updateKeypass(pageId, "abc");
      signInAs(BOB);
      await updateKeypass(pageId, "hijacked");
      expect(await tryKeypass("open sesame")).toEqual(REFUSED);
    });

    it("doesn't stop the owner from deleting the page", async () => {
      expect(await deletePage(pageId)).toEqual({ ok: true });
      expect(await findPage(pageId)).toBeUndefined();
    });
  });

  it("doesn't count right keypasses, and they clear the visitor's wrong ones", async () => {
    skipFailureDelay();
    const { id: pageId } = await insertPage(state.testDb!.db, { userId: "alice" });
    for (let round = 0; round < 3; round += 1) {
      for (let i = 0; i < 4; i += 1) {
        expect(await unlockPage(undefined, form({ pageId, keypass: "wrong" }))).toEqual({
          error: "That keypass does not match this page.",
        });
      }
      await expect(
        unlockPage(undefined, form({ pageId, keypass: "open sesame" })),
      ).rejects.toThrow(RedirectError);
    }
  });

  it("issues a cookie that stops working once the owner changes the keypass", async () => {
    const page = await insertPage(state.testDb!.db, {
      userId: "alice",
      keypass: "open sesame",
    });
    await unlockPage(
      undefined,
      form({ pageId: page.id, keypass: "open sesame" }),
    ).catch(() => {});
    const token = state.jar!.valueOf(PAGE_ACCESS_COOKIE);

    await updateKeypass(page.id, "brand new");

    const { keypass } = await findPage(page.id);
    expect(verifyPageAccess(page.id, token, keypass)).toBe(false);
  });
});
