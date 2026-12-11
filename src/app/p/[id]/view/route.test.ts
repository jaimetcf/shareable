import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PAGE_ACCESS_COOKIE, signPageAccess } from "@/lib/access";
import { createTestDb, insertPage, insertUser, type TestDb } from "@/test/db";
import { createCookieJar, type CookieJar } from "@/test/next-mocks";

const state = vi.hoisted(() => ({
  testDb: null as TestDb | null,
  jar: null as CookieJar | null,
}));

vi.mock("@/db", () => ({ getDb: () => state.testDb!.db }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => state.jar) }));

import { GET } from "./route";

const ORIGIN = "https://shareable.test";
const HTML = "<!DOCTYPE html><h1>Private report</h1>";
const KEYPASS = "open sesame";

function get(id: string) {
  return GET(new Request(`${ORIGIN}/p/${id}/view`), {
    params: Promise.resolve({ id }),
  });
}

let pageId: string;

beforeAll(async () => {
  state.testDb = await createTestDb();
});

afterAll(async () => {
  await state.testDb?.close();
});

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
  state.jar = createCookieJar();
  await state.testDb!.reset();
  await insertUser(state.testDb!.db, { id: "alice" });
  pageId = (
    await insertPage(state.testDb!.db, {
      userId: "alice",
      html: HTML,
      keypass: KEYPASS,
    })
  ).id;
});

describe("GET /p/[id]/view", () => {
  describe("with a valid access cookie", () => {
    beforeEach(() => {
      state.jar = createCookieJar({
        [PAGE_ACCESS_COOKIE]: signPageAccess(pageId, KEYPASS),
      });
    });

    it("serves the stored HTML unchanged", async () => {
      const response = await get(pageId);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(HTML);
    });

    it("sends the expected security headers", async () => {
      const response = await get(pageId);
      expect(Object.fromEntries(response.headers)).toEqual({
        "content-type": "text/html; charset=utf-8",
        "content-disposition": "inline",
        "content-security-policy":
          "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      });
    });

    it("sandboxes the page without allow-same-origin", async () => {
      // Without allow-same-origin the hosted HTML runs in an opaque origin and
      // can't read the app's cookies or call its APIs as the visitor.
      const csp = (await get(pageId)).headers.get("content-security-policy")!;
      expect(csp.split(" ")[0]).toBe("sandbox");
      expect(csp).not.toContain("allow-same-origin");
      expect(csp).not.toContain("allow-top-navigation");
    });
  });

  describe("Markdown pages", () => {
    beforeEach(async () => {
      pageId = (
        await insertPage(state.testDb!.db, {
          userId: "alice",
          fileName: "notes.md",
          html: "# Private report\n\nSome **bold** text.",
          keypass: KEYPASS,
        })
      ).id;
      state.jar = createCookieJar({
        [PAGE_ACCESS_COOKIE]: signPageAccess(pageId, KEYPASS),
      });
    });

    it("serves Markdown rendered as an HTML document", async () => {
      const response = await get(pageId);
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toMatch(/^<!DOCTYPE html>/);
      expect(body).toContain("<title>notes.md</title>");
      expect(body).toContain('<h1 id="private-report">Private report</h1>');
      expect(body).toContain("<strong>bold</strong>");
    });

    it("sends the same headers as HTML pages, but with a sandbox that blocks scripts", async () => {
      const response = await get(pageId);
      expect(Object.fromEntries(response.headers)).toEqual({
        "content-type": "text/html; charset=utf-8",
        "content-disposition": "inline",
        "content-security-policy":
          "sandbox allow-popups allow-popups-to-escape-sandbox allow-downloads",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      });
    });

    it("redirects to the keypass gate without a cookie", async () => {
      state.jar = createCookieJar();
      const response = await get(pageId);
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${ORIGIN}/p/${pageId}`);
      expect(await response.text()).not.toContain("Private report");
    });
  });

  describe("without a valid access cookie", () => {
    async function expectRedirectToGate(response: Response) {
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${ORIGIN}/p/${pageId}`);
      expect(await response.text()).not.toContain("Private report");
    }

    it("redirects to the keypass gate when there is no cookie", async () => {
      await expectRedirectToGate(await get(pageId));
    });

    it("redirects when the cookie is garbage", async () => {
      state.jar = createCookieJar({ [PAGE_ACCESS_COOKIE]: "not-a-token" });
      await expectRedirectToGate(await get(pageId));
    });

    it("redirects when the cookie was issued for another page", async () => {
      const other = await insertPage(state.testDb!.db, {
        userId: "alice",
        keypass: KEYPASS,
      });
      state.jar = createCookieJar({
        [PAGE_ACCESS_COOKIE]: signPageAccess(other.id, KEYPASS),
      });
      await expectRedirectToGate(await get(pageId));
    });

    it("redirects when the keypass has changed since the cookie was issued", async () => {
      state.jar = createCookieJar({
        [PAGE_ACCESS_COOKIE]: signPageAccess(pageId, "old keypass"),
      });
      await expectRedirectToGate(await get(pageId));
    });

    it("redirects when the cookie has expired", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
        const token = signPageAccess(pageId, KEYPASS);
        vi.setSystemTime(new Date("2026-01-01T12:00:00.001Z"));
        state.jar = createCookieJar({ [PAGE_ACCESS_COOKIE]: token });

        await expectRedirectToGate(await get(pageId));
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("unknown pages", () => {
    async function expectNotFoundPage(response: Response) {
      expect(response.status).toBe(404);
      const body = await response.text();
      expect(body).toContain("<h1>Page not found</h1>");
      expect(body).toContain('<a href="/">Back home</a>');
      expect(body).not.toContain("Private report");
    }

    it("shows the not-found page for an id that is not a UUID", async () => {
      await expectNotFoundPage(await get("not-a-uuid"));
    });

    it("shows the not-found page for a page that does not exist", async () => {
      state.jar = createCookieJar({
        [PAGE_ACCESS_COOKIE]: signPageAccess(pageId, KEYPASS),
      });
      await expectNotFoundPage(await get(crypto.randomUUID()));
    });

    it("sends the not-found page as uncached HTML that cannot run scripts", async () => {
      const response = await get(crypto.randomUUID());
      expect(Object.fromEntries(response.headers)).toEqual({
        "content-type": "text/html; charset=utf-8",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      });
    });
  });
});
