import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PAGE_ACCESS_COOKIE,
  keypassMatches,
  signPageAccess,
  verifyPageAccess,
} from "@/lib/access";

const SECRET = "test-secret-for-access-tokens";
const PAGE_ID = "page-123";
const KEYPASS = "correct horse battery staple";
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const NOW = new Date("2026-01-01T00:00:00.000Z");

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Replaces one dot-separated part of a token. */
function withPart(token: string, index: number, value: string) {
  const parts = token.split(".");
  parts[index] = value;
  return parts.join(".");
}

/** Flips the first character of a base64url string to a different valid one. */
function flipFirstChar(value: string) {
  return (value[0] === "A" ? "B" : "A") + value.slice(1);
}

describe("PAGE_ACCESS_COOKIE", () => {
  it("has the expected cookie name", () => {
    expect(PAGE_ACCESS_COOKIE).toBe("shareable_pass");
  });
});

describe("keypassMatches", () => {
  it("returns true for identical keypasses", () => {
    expect(keypassMatches(KEYPASS, KEYPASS)).toBe(true);
  });

  it("returns false for different keypasses", () => {
    expect(keypassMatches(KEYPASS, "wrong keypass")).toBe(false);
  });

  it("is case-sensitive", () => {
    expect(keypassMatches("Secret", "secret")).toBe(false);
  });

  it("does not trim whitespace", () => {
    expect(keypassMatches("secret", "secret ")).toBe(false);
  });

  it("handles inputs of different lengths without throwing", () => {
    // timingSafeEqual throws on unequal lengths; hashing first must prevent that.
    expect(() => keypassMatches("a", "a much longer keypass")).not.toThrow();
    expect(keypassMatches("a", "a much longer keypass")).toBe(false);
  });

  it("handles empty strings", () => {
    expect(keypassMatches("", "")).toBe(true);
    expect(keypassMatches("", "x")).toBe(false);
  });
});

describe("signPageAccess", () => {
  it("produces a token of the form exp.digest.signature", () => {
    const token = signPageAccess(PAGE_ID, KEYPASS);
    const parts = token.split(".");

    expect(parts).toHaveLength(3);
    for (const part of parts) expect(part).not.toBe("");
    expect(parts[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("sets the expiry 12 hours from now", () => {
    const [exp] = signPageAccess(PAGE_ID, KEYPASS).split(".");
    expect(Number(exp)).toBe(NOW.getTime() + TWELVE_HOURS_MS);
  });

  it("does not contain the keypass in plain text", () => {
    expect(signPageAccess(PAGE_ID, KEYPASS)).not.toContain(KEYPASS);
  });

  it("is deterministic for the same inputs and time", () => {
    expect(signPageAccess(PAGE_ID, KEYPASS)).toBe(
      signPageAccess(PAGE_ID, KEYPASS),
    );
  });

  it("throws when BETTER_AUTH_SECRET is not set", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    expect(() => signPageAccess(PAGE_ID, KEYPASS)).toThrow(
      "BETTER_AUTH_SECRET is not set.",
    );
  });

  it("throws when BETTER_AUTH_SECRET is empty", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    expect(() => signPageAccess(PAGE_ID, KEYPASS)).toThrow(
      "BETTER_AUTH_SECRET is not set.",
    );
  });
});

describe("verifyPageAccess", () => {
  describe("valid tokens", () => {
    it("accepts a freshly signed token", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(true);
    });

    it("accepts a token just before it expires", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.advanceTimersByTime(TWELVE_HOURS_MS - 1);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(true);
    });

    it("accepts a token at the exact expiry instant", () => {
      // The check is `exp < now`, so exp === now is still valid.
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.advanceTimersByTime(TWELVE_HOURS_MS);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(true);
    });
  });

  describe("expiry", () => {
    it("rejects a token 1 ms after it expires", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.advanceTimersByTime(TWELVE_HOURS_MS + 1);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(false);
    });

    it("rejects a token long after it expires", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(false);
    });
  });

  describe("missing or malformed tokens", () => {
    it.each([
      ["undefined", undefined],
      ["an empty string", ""],
      ["a single part", "abc"],
      ["two parts", "abc.def"],
      ["an empty exp", ".def.ghi"],
      ["an empty digest", "abc..ghi"],
      ["an empty signature", "abc.def."],
      ["only dots", ".."],
    ])("rejects %s", (_label, token) => {
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(false);
    });

    it("rejects a token with extra parts appended", () => {
      // split(".") ignores parts past the third, but the signature still has to
      // match, so a forged 4th part must not make a bad token valid.
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const forged = withPart(token, 2, "forged") + ".extra";
      expect(verifyPageAccess(PAGE_ID, forged, KEYPASS)).toBe(false);
    });
  });

  describe("tampering", () => {
    it("rejects a token whose signature was altered", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const signature = token.split(".")[2];
      const tampered = withPart(token, 2, flipFirstChar(signature));
      expect(verifyPageAccess(PAGE_ID, tampered, KEYPASS)).toBe(false);
    });

    it("rejects a signature of a different length without throwing", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const shortened = withPart(token, 2, "short");
      expect(() => verifyPageAccess(PAGE_ID, shortened, KEYPASS)).not.toThrow();
      expect(verifyPageAccess(PAGE_ID, shortened, KEYPASS)).toBe(false);
    });

    it("rejects a token whose expiry was extended", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const [exp] = token.split(".");
      const extended = withPart(
        token,
        0,
        String(Number(exp) + 30 * 24 * 60 * 60 * 1000),
      );
      expect(verifyPageAccess(PAGE_ID, extended, KEYPASS)).toBe(false);
    });

    it("rejects an extended expiry even once the original has passed", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const [exp] = token.split(".");
      const extended = withPart(token, 0, String(Number(exp) + TWELVE_HOURS_MS));
      vi.advanceTimersByTime(TWELVE_HOURS_MS + 1);
      expect(verifyPageAccess(PAGE_ID, extended, KEYPASS)).toBe(false);
    });

    it("rejects a token whose keypass digest was altered", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      const digest = token.split(".")[1];
      const tampered = withPart(token, 1, flipFirstChar(digest));
      expect(verifyPageAccess(PAGE_ID, tampered, KEYPASS)).toBe(false);
    });
  });

  describe("binding to the page and keypass", () => {
    it("rejects a token signed for a different page", () => {
      const token = signPageAccess("other-page", KEYPASS);
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(false);
    });

    it("rejects a token after the page's keypass changes", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      expect(verifyPageAccess(PAGE_ID, token, "new keypass")).toBe(false);
    });

    it("accepts a new token signed with the new keypass", () => {
      const token = signPageAccess(PAGE_ID, "new keypass");
      expect(verifyPageAccess(PAGE_ID, token, "new keypass")).toBe(true);
    });
  });

  describe("secret", () => {
    it("rejects a token signed with a different secret", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.stubEnv("BETTER_AUTH_SECRET", "a-rotated-secret");
      expect(verifyPageAccess(PAGE_ID, token, KEYPASS)).toBe(false);
    });

    it("throws when BETTER_AUTH_SECRET is not set", () => {
      const token = signPageAccess(PAGE_ID, KEYPASS);
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);
      expect(() => verifyPageAccess(PAGE_ID, token, KEYPASS)).toThrow(
        "BETTER_AUTH_SECRET is not set.",
      );
    });

    it("returns false for a missing token before reading the secret", () => {
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);
      expect(verifyPageAccess(PAGE_ID, undefined, KEYPASS)).toBe(false);
    });
  });
});
