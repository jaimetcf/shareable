# Keypass storage: plain text vs. hashed

> **Status:** analysis only. No code has been changed. This document records why keypasses are stored in plain text today, what hashing them would take, and a related issue with the unlock cookie. See also section 8 of [architecture.md](./architecture.md#8-notable-design-decisions-and-trade-offs).

## Summary

Keypasses are stored in plain text in the `page.keypass` column. This isn't required by the architecture. It follows from one product choice: letting the owner see and copy a page's keypass again from the dashboard at any time.

Nothing else in the code prevents hashing. Every place that uses the keypass can work with a hash. The only thing the owner would lose is the ability to see an existing keypass again.

## Where the keypass is used today

| Where | What it does today | With a hashed keypass |
|---|---|---|
| `uploadPage` / `updateKeypass` (`src/app/actions/pages.ts`) | Save the keypass as typed. | Save a hash instead. Validation (4–200 characters) still runs on the typed value first. |
| `keypassMatches` (`src/lib/access.ts`) | Hashes both values with SHA-256 and compares them. | Check the typed keypass against the stored hash. This only runs when a visitor submits the unlock form. |
| `signPageAccess` / `verifyPageAccess` (`src/lib/access.ts`) | Put a SHA-256 of the keypass in the unlock cookie, so changing the keypass invalidates old cookies. | Derive that part from the **stored hash** instead, for example a keyed hash of it. Changing the keypass still produces a new hash, so old cookies still stop working. |
| `listPages`, `PageSummary` and the Dashboard (`src/lib/pages.ts`, `src/lib/page-types.ts`, `src/components/dashboard.tsx`) | Send every keypass to the browser to show and copy. | This is the only real change. See below. |

## What the owner would lose

The Dashboard couldn't show an existing keypass, because the server would no longer know it. The usual approach:

- Show and copy the keypass only when it's set (at upload, or with "Set keypass").
- Remove the show and copy buttons from the page list.
- An owner who forgets a keypass sets a new one, which the app already supports.

This also stops the dashboard from sending every keypass to the browser on each load, which it does today.

## Things to get right if hashing is implemented

1. **Use a slow, salted hash.** Keypasses can be as short as 4 characters, so plain SHA-256 can be cracked very quickly if the database leaks. Use `scrypt` (built into `node:crypto`, so no new dependency), Argon2 or bcrypt. better-auth may also export the password-hashing helpers it uses for `account.password`. Check the installed version before relying on that.
2. **The slower hash only affects unlocking.** Opening `/p/[id]/view` checks only the cookie, not the keypass. The extra time on unlock (tens of milliseconds for `scrypt`) also slows down guessing, on top of the limits on wrong keypasses described in section 4.3 of `architecture.md`.
3. **Existing data needs a one-time conversion.** Rows already in the database hold plain-text keypasses. Either convert them with a script, or store hashes with a prefix (like `scrypt$…`) so the code can tell the two formats apart during a transition. Existing unlock cookies would stop working once the cookie format changes, so visitors would need to enter the keypass again.

## Related issue: the unlock cookie exposes a weak keypass hash

The `shareable_pass` cookie contains an unsalted SHA-256 of the keypass (the middle part of the token built by `signPageAccess`). Anyone who obtains a visitor's cookie could run guesses offline against that value, and short keypasses would fall quickly.

This exists today, whether or not keypasses are hashed in the database. Basing the cookie on the stored salted hash, as described in the table above, fixes it as well.
