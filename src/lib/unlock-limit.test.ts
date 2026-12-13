import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { unlockLimit } from "@/db/schema";
import { createTestDb, insertPage, insertUser, type TestDb } from "@/test/db";

const state = vi.hoisted(() => ({ testDb: null as TestDb | null }));
vi.mock("@/db", () => ({ getDb: () => state.testDb!.db }));

import {
  forgiveUnlockTries,
  resetUnlockTries,
  takeUnlockTry,
  tooManyTriesMessage,
  UNLOCK_LIMITS,
  visitorKey,
} from "@/lib/unlock-limit";

const START = new Date("2026-03-02T12:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let pageId: string;

/** Moves the clock to `ms` after the start of the test. */
const at = (ms: number) => vi.setSystemTime(START.getTime() + ms);
const after = (ms: number) => new Date(START.getTime() + ms);
const rows = () => state.testDb!.db.select().from(unlockLimit);

/** Takes `count` tries and expects all of them to be accepted. */
async function take(count: number, visitor = "ann") {
  for (let i = 0; i < count; i += 1) expect(await takeUnlockTry(pageId, visitor)).toBeNull();
}

beforeAll(async () => {
  state.testDb = await createTestDb();
});
afterAll(async () => {
  await state.testDb?.close();
});
beforeEach(async () => {
  // Only the date: PGlite needs real timers.
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
  await state.testDb!.reset();
  await insertUser(state.testDb!.db, { id: "alice" });
  pageId = (await insertPage(state.testDb!.db, { userId: "alice" })).id;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("takeUnlockTry", () => {
  it("uses the documented limits", () => {
    expect(UNLOCK_LIMITS).toEqual({
      visitorMinute: { max: 5, windowMs: MINUTE },
      visitorDay: { max: 20, windowMs: DAY },
      pageDay: { max: 100, windowMs: DAY },
    });
  });

  it("accepts 5 tries a minute from one visitor, then refuses until the minute is over", async () => {
    await take(5);
    at(MINUTE - 1);
    expect(await takeUnlockTry(pageId, "ann")).toEqual(after(MINUTE));
    at(MINUTE);
    await take(5);
    expect(await takeUnlockTry(pageId, "ann")).toEqual(after(2 * MINUTE));
  });

  it("accepts 20 tries a day from one visitor, then refuses until the day is over", async () => {
    for (let minute = 0; minute < 4; minute += 1) {
      at(minute * MINUTE);
      await take(5);
    }
    at(5 * MINUTE);
    expect(await takeUnlockTry(pageId, "ann")).toEqual(after(DAY));
    at(DAY - 1);
    expect(await takeUnlockTry(pageId, "ann")).toEqual(after(DAY));
    at(DAY);
    await take(1);
  });

  it("accepts 100 tries a day on one page, however many visitors they come from", async () => {
    for (let i = 0; i < 100; i += 1) await take(1, `visitor ${i}`);
    expect(await takeUnlockTry(pageId, "someone new")).toEqual(after(DAY));
    at(DAY);
    await take(1, "someone new");
  });

  it("counts each visitor and each page separately", async () => {
    await take(5, "ann");
    await take(5, "ben");
    const other = await insertPage(state.testDb!.db, { userId: "alice" });
    expect(await takeUnlockTry(other.id, "ann")).toBeNull();
    expect(await takeUnlockTry(pageId, "ann")).not.toBeNull();
  });

  it("doesn't count or store refused tries, so they neither extend the wait nor use up the page", async () => {
    await take(5);
    const before = await rows();
    at(30_000);
    for (let i = 0; i < 10; i += 1) {
      expect(await takeUnlockTry(pageId, "ann")).toEqual(after(MINUTE));
    }
    expect(await rows()).toEqual(before);
  });

  it("stores nothing for new visitors while the page is refusing everyone", async () => {
    for (let i = 0; i < 20; i += 1) await take(5, `visitor ${i}`);
    const before = (await rows()).length;
    await takeUnlockTry(pageId, "someone new");
    expect(await rows()).toHaveLength(before);
  });

  it("lets no more than the limit through when tries arrive at the same moment", async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () => takeUnlockTry(pageId, "ann")),
    );
    expect(results.filter((refused) => refused === null)).toHaveLength(5);
    // The refused ones didn't use up the day or the page either.
    expect((await rows()).map((row) => row.tries)).toEqual([5, 5, 5]);
  });

  it("removes counts that are over, for every page", async () => {
    await take(2);
    const other = await insertPage(state.testDb!.db, { userId: "alice" });
    at(DAY);
    await takeUnlockTry(other.id, "ben");
    expect((await rows()).map((row) => row.pageId)).toEqual([other.id, other.id, other.id]);
  });
});

describe("forgiveUnlockTries", () => {
  it("clears the visitor's tries and gives the page back only the right one", async () => {
    await take(3, "ben");
    await take(5, "ann");
    await forgiveUnlockTries(pageId, "ann");

    const left = await rows();
    expect(left.find((row) => row.scope === "page")!.tries).toBe(7);
    expect(left.some((row) => row.scope.endsWith(":ann"))).toBe(false);
    expect(left.filter((row) => row.scope.endsWith(":ben"))).toHaveLength(2);
    await take(5, "ann");
  });
});

describe("resetUnlockTries", () => {
  it("clears every count of that page and no other", async () => {
    const other = await insertPage(state.testDb!.db, { userId: "alice" });
    await take(5);
    await takeUnlockTry(other.id, "ann");

    await resetUnlockTries(pageId);

    expect((await rows()).every((row) => row.pageId === other.id)).toBe(true);
    await take(5);
  });
});

describe("visitorKey", () => {
  const key = (forwardedFor?: string) =>
    visitorKey(new Headers(forwardedFor === undefined ? {} : { "x-forwarded-for": forwardedFor }));

  it("is the same for the same address and different for others, without containing it", () => {
    expect(key("203.0.113.1")).toBe(key("203.0.113.1"));
    expect(key("203.0.113.1")).not.toBe(key("203.0.113.2"));
    expect(key("203.0.113.1")).not.toContain("203");
  });

  it("depends on the secret, so addresses can't be looked up from the database", () => {
    const before = key("203.0.113.1");
    vi.stubEnv("BETTER_AUTH_SECRET", "another-secret");
    expect(key("203.0.113.1")).not.toBe(before);
  });

  it("uses the last address, which the visitor can't make up", () => {
    expect(key("1.2.3.4, 203.0.113.1")).toBe(key("203.0.113.1"));
    expect(key("5.6.7.8,203.0.113.1")).toBe(key("203.0.113.1"));
  });

  it.each([
    ["addresses in the same IPv6 /64", "2001:db8:1:2::1", "2001:db8:1:2:aaaa:bbbb:cccc:dddd"],
    ["spellings of one IPv6 address", "2001:DB8:0:0:0:0:0:1", "2001:db8::1"],
    ["an IPv4 address written as IPv6", "::ffff:203.0.113.1", "203.0.113.1"],
    ["no address and an invalid one", "", "not an address"],
  ])("treats %s as one visitor", (_label, a, b) => {
    expect(key(a)).toBe(key(b));
  });

  it("tells IPv6 /64 networks apart", () => {
    expect(key("2001:db8:1:2::1")).not.toBe(key("2001:db8:1:3::1"));
    expect(key("::1")).not.toBe(key());
  });
});

describe("tooManyTriesMessage", () => {
  it.each([
    [1, "1 minute"],
    [MINUTE, "1 minute"],
    [MINUTE + 1, "2 minutes"],
    [59 * MINUTE, "59 minutes"],
    [HOUR, "1 hour"],
    [HOUR + 1, "2 hours"],
    [DAY, "24 hours"],
    [-5, "1 minute"],
  ])("rounds a wait of %i ms up to %s", (ms, wait) => {
    expect(tooManyTriesMessage(after(ms))).toBe(
      `Too many wrong keypasses for this page. Try again in ${wait}.`,
    );
  });
});
