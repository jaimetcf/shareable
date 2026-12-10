import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

let counter = 0;

/** A made-up client IP address, different for every test. */
export function uniqueClientIp() {
  counter += 1;
  const n = (process.pid * 1000 + counter) % 16_777_216;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

/**
 * Better Auth rate-limits sign-up and sign-in to 3 attempts per 10 seconds per
 * client IP, which it reads from the X-Forwarded-For header. In production a
 * proxy (such as Vercel's) sets that header. Locally there is no proxy, so
 * every request would share one limit and the tests would block each other.
 *
 * Each test therefore sends its own X-Forwarded-For address, as a separate
 * visitor behind a proxy would. Contexts a test opens itself with
 * `browser.newContext()` or `browser.newPage()` get the same address.
 */
export const test = base.extend({
  // The callback is named `provide`, not Playwright's usual `use`, so ESLint's
  // React Hooks rule doesn't mistake it for React's use() hook.
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ "x-forwarded-for": uniqueClientIp() });
  },
});
