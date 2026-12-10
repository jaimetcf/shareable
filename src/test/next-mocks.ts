import { vi } from "vitest";

/**
 * Stand-ins for Next.js request APIs that only work inside a real request.
 * Use from a vi.mock factory, e.g.
 *   vi.mock("next/navigation", () => navigationMock());
 */

/** Thrown by the mocked redirect(), so tests can assert on the target URL. */
export class RedirectError extends Error {
  constructor(public readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
    this.name = "RedirectError";
  }
}

/** Thrown by the mocked notFound(). */
export class NotFoundError extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
    this.name = "NotFoundError";
  }
}

export function navigationMock() {
  return {
    redirect: vi.fn((url: string) => {
      throw new RedirectError(url);
    }),
    notFound: vi.fn(() => {
      throw new NotFoundError();
    }),
  };
}

export type CookieOptions = Record<string, unknown>;

/** A minimal in-memory cookie jar with the get/set calls the app uses. */
export function createCookieJar(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const options = new Map<string, CookieOptions>();

  return {
    get: vi.fn((name: string) =>
      values.has(name) ? { name, value: values.get(name)! } : undefined,
    ),
    set: vi.fn((name: string, value: string, opts: CookieOptions = {}) => {
      values.set(name, value);
      options.set(name, opts);
    }),
    /** Test helper: the options passed to set() for a cookie. */
    optionsFor: (name: string) => options.get(name),
    /** Test helper: the raw value of a cookie. */
    valueOf: (name: string) => values.get(name),
  };
}

export type CookieJar = ReturnType<typeof createCookieJar>;
