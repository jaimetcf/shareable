import "server-only";

import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

import { and, eq, gt, inArray, lt, lte, or, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { unlockLimit } from "@/db/schema";
import { secret } from "@/lib/access";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * How many wrong keypasses are accepted for one page, and for how long they
 * count. The time starts at the first try.
 *
 * The first two are for one visitor. The last is for everyone together: it
 * stops guessing from many addresses, which the others can't.
 */
export const UNLOCK_LIMITS = {
  visitorMinute: { max: 5, windowMs: MINUTE_MS },
  visitorDay: { max: 20, windowMs: DAY_MS },
  pageDay: { max: 100, windowMs: DAY_MS },
} as const;

const PAGE_SCOPE = "page";
const visitorScopes = (visitor: string) => [`minute:${visitor}`, `day:${visitor}`];

/** The order matters: a visitor who is refused doesn't use up the page's tries. */
function rulesFor(visitor: string) {
  const [minute, day] = visitorScopes(visitor);
  return [
    { scope: minute, ...UNLOCK_LIMITS.visitorMinute },
    { scope: day, ...UNLOCK_LIMITS.visitorDay },
    { scope: PAGE_SCOPE, ...UNLOCK_LIMITS.pageDay },
  ];
}

/** An IPv6 user usually has a whole /64 network, so that counts as one address. */
function networkOf(address: string) {
  const ip = address.trim().replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIPv4(ip)) return ip;
  if (!isIPv6(ip) || ip.includes("%")) return "unknown";
  // URL gives every spelling of an address the same form, with "::" for zeros.
  const [left, right] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const groups = left ? left.split(":") : [];
  if (right !== undefined) {
    const after = right ? right.split(":") : [];
    groups.push(...Array(8 - groups.length - after.length).fill("0"), ...after);
  }
  return groups.slice(0, 4).join(":");
}

/**
 * Identifies a visitor by IP address, as a keyed hash so that addresses aren't
 * stored. The last address in X-Forwarded-For is the one added by the proxy in
 * front of the app (Vercel sends only one); earlier ones can be made up by the
 * visitor. Visitors without a usable address are counted together.
 */
export function visitorKey(headers: Pick<Headers, "get">) {
  const address = headers.get("x-forwarded-for")?.split(",").pop() ?? "";
  return createHmac("sha256", secret())
    .update(`unlock-visitor:${networkOf(address)}`)
    .digest("base64url");
}

/**
 * Counts one try to unlock a page. Returns null if the keypass may be checked,
 * or the time until which tries are refused.
 *
 * Call it before checking the keypass. Each count is raised by a single
 * statement that can't go past the limit, so sending many tries at the same
 * moment doesn't get more of them through.
 */
export async function takeUnlockTry(pageId: string, visitor: string): Promise<Date | null> {
  const db = getDb();
  const now = new Date();
  const rules = rulesFor(visitor);

  // Look first, so refused tries write nothing: otherwise someone who keeps
  // changing address could fill the table.
  const active = await db
    .select()
    .from(unlockLimit)
    .where(
      and(
        eq(unlockLimit.pageId, pageId),
        inArray(
          unlockLimit.scope,
          rules.map((rule) => rule.scope),
        ),
        gt(unlockLimit.resetsAt, now),
      ),
    );
  const refusedUntil = rules.flatMap(({ scope, max }) =>
    active.filter((row) => row.scope === scope && row.tries >= max).map((row) => row.resetsAt),
  );
  if (refusedUntil.length > 0) {
    return new Date(Math.max(...refusedUntil.map((date) => date.getTime())));
  }

  // The first try on a page in a while: a good moment to drop old counts.
  if (!active.some((row) => row.scope === PAGE_SCOPE)) {
    await db.delete(unlockLimit).where(lte(unlockLimit.resetsAt, now));
  }

  for (const { scope, max, windowMs } of rules) {
    const resetsAt = new Date(now.getTime() + windowMs);
    const expired = lte(unlockLimit.resetsAt, now);
    const taken = await db
      .insert(unlockLimit)
      .values({ pageId, scope, tries: 1, resetsAt })
      .onConflictDoUpdate({
        target: [unlockLimit.pageId, unlockLimit.scope],
        set: {
          tries: sql`case when ${expired} then 1 else ${unlockLimit.tries} + 1 end`,
          resetsAt: sql`case when ${expired} then excluded.resets_at else ${unlockLimit.resetsAt} end`,
        },
        setWhere: or(expired, lt(unlockLimit.tries, max)),
      })
      .returning({ tries: unlockLimit.tries });
    // Others took the last tries since the look above.
    if (taken.length === 0) return resetsAt;
  }
  return null;
}

/**
 * Call when the keypass was right: only wrong ones should count. The visitor
 * starts afresh, and the page gets back the one try that takeUnlockTry counted.
 */
export async function forgiveUnlockTries(pageId: string, visitor: string) {
  const db = getDb();
  await db
    .delete(unlockLimit)
    .where(
      and(eq(unlockLimit.pageId, pageId), inArray(unlockLimit.scope, visitorScopes(visitor))),
    );
  await db
    .update(unlockLimit)
    .set({ tries: sql`greatest(${unlockLimit.tries} - 1, 0)` })
    .where(and(eq(unlockLimit.pageId, pageId), eq(unlockLimit.scope, PAGE_SCOPE)));
}

/** Call when the page has a new keypass: earlier guesses no longer help anyone. */
export async function resetUnlockTries(pageId: string) {
  await getDb().delete(unlockLimit).where(eq(unlockLimit.pageId, pageId));
}

/** What a refused visitor is told, such as "… Try again in 5 minutes." */
export function tooManyTriesMessage(refusedUntil: Date) {
  const minutes = Math.max(1, Math.ceil((refusedUntil.getTime() - Date.now()) / MINUTE_MS));
  const [count, unit] = minutes < 60 ? [minutes, "minute"] : [Math.ceil(minutes / 60), "hour"];
  return `Too many wrong keypasses for this page. Try again in ${count} ${unit}${count === 1 ? "" : "s"}.`;
}
