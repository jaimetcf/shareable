# Unit Tests Plan

This document lists every unit test in the project: what area it belongs to, which file it is in, and what it checks. It also explains how to run the tests.

The tests follow the order in [unit_test_recommendations.md](./unit_test_recommendations.md), "What to test first (best value for effort)". There are **425 tests in 13 files**.

| # | Area | Test file | Tests |
|---|---|---|---|
| 1 | [Page access tokens](#1-page-access-tokens) | `src/lib/access.test.ts` | 38 |
| 2 | [Page validators and database queries](#2-page-validators-and-database-queries) | `src/lib/pages.test.ts` | 77 |
| 3 | [Server actions](#3-server-actions) | `src/app/actions/pages.test.ts` | 45 |
| 4 | [View Route Handler](#4-view-route-handler) | `src/app/p/[id]/view/route.test.ts` | 14 |
| 5 | [Client components](#5-client-components) | `src/components/keypass-gate.test.tsx` | 8 |
| | | `src/components/auth-screen.test.tsx` | 12 |
| | | `src/components/dashboard.test.tsx` | 83 |
| 6 | [Markdown rendering](#6-markdown-rendering) | `src/lib/markdown.test.ts` | 11 |
| 7 | [Sorting pages](#7-sorting-pages) | `src/lib/sort-pages.test.ts` | 24 |
| 8 | [Searching pages](#8-searching-pages) | `src/lib/search-pages.test.ts` | 47 |
| | | `src/lib/phonetic.test.ts` | 32 |
| 9 | [Auth checks](#9-auth-checks) | `src/lib/auth-guard.test.ts` | 7 |
| 10 | [Unlock limits](#10-unlock-limits) | `src/lib/unlock-limit.test.ts` | 27 |

Each test file sits next to the file it tests. For example, `src/lib/access.test.ts` tests `src/lib/access.ts`.

## Branch tags

A test that was added or changed on a feature branch has a badge with the branch name after its test name:

| Badge | Used for |
|---|---|
| ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | Red: fixes (branches that start with `fix/`) |
| ![add/host-markdown-files](./badges/add_host-markdown-files.svg) ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) ![add/sort-page-cards](./badges/add_sort-page-cards.svg) ![add/search-page-cards](./badges/add_search-page-cards.svg) ![refactor/auth-checks](./badges/refactor_auth-checks.svg) ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | Green: all other changes |

A badge on a heading or at the top of a section means every test there was added on that branch. Tests without a badge are older than this convention.

To find every test of a change, search this file's Markdown source (not the rendered page) for the branch name. Each badge is an image in `docs/badges/`, with the branch name as its alternative text. A new branch needs its own image there.

## How the tests are set up

- **Test runner:** [Vitest](https://vitest.dev/). Settings are in `vitest.config.mts` at the project root.
- **Two test groups ("projects"):**
  - `server` runs the tests in `src/lib` and `src/app` in a Node.js environment.
  - `components` runs the tests in `src/components` in a simulated browser (jsdom), using React Testing Library.
- **Database:** tests that need a database use PGlite, a real Postgres that runs in memory. Its tables are built from `src/db/schema.ts`, so they always match the real schema. No Docker container, `DATABASE_URL` or `.env` file is needed.
- **Shared helpers** in `src/test/`:

| File | Purpose |
|---|---|
| `src/test/db.ts` | Creates the in-memory database (`createTestDb`), empties it between tests (`reset`), and inserts test users and pages (`insertUser`, `insertPage`). |
| `src/test/next-mocks.ts` | Stand-ins for Next.js functions that only work during a real request: `redirect()` (it throws `RedirectError`) and `cookies()` (an in-memory cookie jar). |
| `src/test/setup-dom.ts` | Runs before each component test file. Adds the jest-dom matchers (such as `toBeDisabled`), unmounts components after each test, and works around a jsdom limitation so files picked with user-event reach the form data, as they do in a real browser. |

## How to run the tests

Run these commands from the project root.

### All tests

| Command | What it does |
|---|---|
| `npm run test:run` | Runs all tests once and exits. Use this before committing and in CI. |
| `npm test` | Runs all tests, then re-runs the affected ones when you save a file. Press `q` to quit. |

### One test group

| Command | What it runs |
|---|---|
| `npx vitest run --project server` | Areas 1 to 4 and 6 to 10 (access tokens, validators and queries, server actions, Route Handler, Markdown rendering, sorting, searching, auth checks, unlock limits) |
| `npx vitest run --project components` | Area 5 (client components) |

### One test file

| Area | Command |
|---|---|
| 1. Page access tokens | `npx vitest run src/lib/access.test.ts` |
| 2. Page validators and database queries | `npx vitest run src/lib/pages.test.ts` |
| 3. Server actions | `npx vitest run src/app/actions/pages.test.ts` |
| 4. View Route Handler | `npx vitest run "src/app/p/[id]/view/route.test.ts"` |
| 5. Keypass gate | `npx vitest run src/components/keypass-gate.test.tsx` |
| 5. Sign-in and sign-up screen | `npx vitest run src/components/auth-screen.test.tsx` |
| 5. Dashboard | `npx vitest run src/components/dashboard.test.tsx` |
| 6. Markdown rendering | `npx vitest run src/lib/markdown.test.ts` |
| 7. Sorting pages | `npx vitest run src/lib/sort-pages.test.ts` |
| 8. Searching pages | `npx vitest run src/lib/search-pages.test.ts` |
| 8. Comparing words by sound | `npx vitest run src/lib/phonetic.test.ts` |
| 9. Auth checks | `npx vitest run src/lib/auth-guard.test.ts` |
| 10. Unlock limits | `npx vitest run src/lib/unlock-limit.test.ts` |

Keep the quotes around the Route Handler path: some shells treat `[id]` as a pattern.

Leave out `run` (for example `npx vitest src/lib/access.test.ts`) to keep watching the file and re-run it when you save.

### Useful options

| Option | Example | What it does |
|---|---|---|
| `--reporter=verbose` | `npx vitest run --reporter=verbose` | Lists every test by name instead of only the totals. |
| `-t "<text>"` | `npx vitest run -t "unlockPage"` | Runs only the tests whose name, or group name, contains the text. |

---

## 1. Page access tokens

**File:** `src/lib/access.test.ts`
**Tests:** `src/lib/access.ts`, the security core. When a visitor enters the right keypass, the app gives them a signed cookie (a token) that lets them view the page for 12 hours.
**Setup:** no database and no mocks. Each test sets `BETTER_AUTH_SECRET` and freezes the clock at a fixed time.

### Cookie name

| Test | What it checks |
|---|---|
| has the expected cookie name | The cookie is called `shareable_pass`. |

### `keypassMatches`: compares a stored keypass with one a visitor typed

| Test | What it checks |
|---|---|
| returns true for identical keypasses | The same keypass matches. |
| returns false for different keypasses | A different keypass doesn't match. |
| is case-sensitive | `Secret` and `secret` don't match. |
| does not trim whitespace | `secret` and `secret ` (with a trailing space) don't match. |
| handles inputs of different lengths without throwing | Keypasses of different lengths are compared without an error. The underlying comparison function throws on different lengths, so this proves the hashing step that prevents it is in place. |
| handles empty strings | Two empty strings match, and an empty string doesn't match a non-empty one. |

### `signPageAccess`: creates a token

| Test | What it checks |
|---|---|
| produces a token of the form exp.digest.signature | The token has three non-empty parts separated by dots, and the last two only use URL-safe characters. |
| sets the expiry 12 hours from now | The first part is the current time plus exactly 12 hours. |
| does not contain the keypass in plain text | The keypass can't be read from the cookie. |
| is deterministic for the same inputs and time | The same page, keypass and time always give the same token. |
| throws when BETTER_AUTH_SECRET is not set | A missing secret causes the error "BETTER_AUTH_SECRET is not set." instead of an insecure token. |
| throws when BETTER_AUTH_SECRET is empty | An empty secret is treated as missing. |

### `verifyPageAccess`: checks a token

**Valid tokens**

| Test | What it checks |
|---|---|
| accepts a freshly signed token | A token just created for a page and keypass is accepted. |
| accepts a token just before it expires | The token still works 1 ms before the 12 hours are up. |
| accepts a token at the exact expiry instant | The token still works at exactly 12 hours, because the code checks "expiry is earlier than now". |

**Expiry**

| Test | What it checks |
|---|---|
| rejects a token 1 ms after it expires | The token stops working 1 ms after 12 hours. |
| rejects a token long after it expires | A week-old token is rejected. |

**Missing or malformed tokens** (each is rejected)

| Test | Token used |
|---|---|
| rejects undefined | No cookie at all |
| rejects an empty string | `""` |
| rejects a single part | `abc` |
| rejects two parts | `abc.def` |
| rejects an empty exp | `.def.ghi` |
| rejects an empty digest | `abc..ghi` |
| rejects an empty signature | `abc.def.` |
| rejects only dots | `..` |
| rejects a token with extra parts appended | A forged signature followed by a fourth part. Extra parts are ignored, so the signature must still be checked. |

**Tampering**

| Test | What it checks |
|---|---|
| rejects a token whose signature was altered | Changing one character of the signature makes the token invalid. |
| rejects a signature of a different length without throwing | A too-short signature is rejected without an error. |
| rejects a token whose expiry was extended | A visitor can't edit the expiry time to keep access for 30 more days. |
| rejects an extended expiry even once the original has passed | An edited expiry doesn't help even after the real one has passed. |
| rejects a token whose keypass digest was altered | Changing the keypass part of the token makes it invalid. |

**Binding to the page and keypass**

| Test | What it checks |
|---|---|
| rejects a token signed for a different page | A cookie for one page can't open another page. |
| rejects a token after the page's keypass changes | Changing a page's keypass locks out everyone who unlocked it before. |
| accepts a new token signed with the new keypass | After a keypass change, a new token for the new keypass works. |

**Secret**

| Test | What it checks |
|---|---|
| rejects a token signed with a different secret | Changing `BETTER_AUTH_SECRET` invalidates all existing tokens. |
| throws when BETTER_AUTH_SECRET is not set | Checking a token without a secret causes an error instead of letting the visitor in. |
| returns false for a missing token before reading the secret | With no cookie, the answer is "no access" even if the secret is missing. |

---

## 2. Page validators and database queries

**File:** `src/lib/pages.test.ts`
**Tests:** `src/lib/pages.ts`, which checks uploaded files and keypasses, and reads pages from the database.
**Setup:** the validator tests need nothing. The database query tests use the in-memory PGlite database with two users, `alice` and `bob`.

### `isPageId`: checks that a page ID is a valid UUID

Page IDs come from the URL, so anything that isn't a UUID is turned away before it reaches the database.

| Test | What it checks |
|---|---|
| accepts a v4 UUID | A normal random UUID is accepted. |
| accepts an uppercase UUID | Uppercase letters are accepted. |
| accepts a v7 UUID | Time-based v7 UUIDs are accepted. |
| accepts one from crypto.randomUUID() | The IDs the app creates are accepted. |
| rejects an empty string | `""` is rejected. |
| rejects a short id | `abc123` is rejected. |
| rejects a UUID without dashes | The 32 hex digits without dashes are rejected. |
| rejects a UUID in braces | `{...}` is rejected. |
| rejects a UUID with surrounding spaces | Leading or trailing spaces are rejected. |
| rejects a UUID with a trailing newline | A trailing `\n` is rejected. |
| rejects a non-hex character | A `g` in the UUID is rejected. |
| rejects version 0 | The version digit must be 1 to 8. |
| rejects version 9 | The version digit must be 1 to 8. |
| rejects the nil UUID | `00000000-0000-0000-0000-000000000000` is rejected. |
| rejects an invalid variant | The variant digit must be 8, 9, a or b. |
| rejects a path traversal attempt | `../../etc/passwd` is rejected. |
| rejects a SQL injection attempt | `' OR 1=1 --` is rejected. |

### `normalizeFileName`: cleans up an uploaded file name

| Test | What it checks |
|---|---|
| keeps a plain file name | `report.html` stays as it is. |
| strips a POSIX path | `/home/me/site/index.html` becomes `index.html`. |
| strips a Windows path | `C:\Users\me\index.html` becomes `index.html`. |
| strips mixed separators | `a/b\c/page.htm` becomes `page.htm`. |
| strips path traversal | `../../etc/passwd.html` becomes `passwd.html`. |
| trims surrounding whitespace | Spaces around the name are removed. |
| returns an empty string for an empty name | `""` stays `""`. |
| returns an empty string when the name ends with a separator | `folder/` becomes `""`, which the upload then rejects. |
| keeps a name of exactly 180 characters | 180 characters is allowed. |
| cuts names longer than 180 characters | Longer names are cut to 180 characters. |
| applies the length limit after stripping the path | A long path with a short file name keeps the full file name. |

### `isHtmlFileName`: checks the file extension

| Test | What it checks |
|---|---|
| accepts page.html | `.html` is accepted. |
| accepts page.htm | `.htm` is accepted. |
| accepts PAGE.HTML | Uppercase extensions are accepted. |
| accepts Page.Htm | Mixed-case extensions are accepted. |
| accepts a.b.html | Extra dots in the name are fine. |
| rejects "" | An empty name is rejected. |
| rejects "page" | A name with no extension is rejected. |
| rejects "page.txt" | Other extensions are rejected. |
| rejects "page.html.exe" | `.html` in the middle of the name doesn't count. |
| rejects "page.xhtml.txt" | Only the real extension counts. |
| rejects "page.htmlx" | Extensions that only start with `html` are rejected. |
| rejects "html" | The word `html` without a dot is rejected. |

### `isMarkdownFileName`: checks for a Markdown file extension ![add/host-markdown-files](./badges/add_host-markdown-files.svg)

| Test | What it checks |
|---|---|
| accepts notes.md | `.md` is accepted. |
| accepts README.MD | Uppercase extensions are accepted. |
| accepts a.b.md | Extra dots in the name are fine. |
| rejects "" | An empty name is rejected. |
| rejects "md" | The word `md` without a dot is rejected. |
| rejects "notes.md.exe" | `.md` in the middle of the name doesn't count. |
| rejects "notes.mdx" | Extensions that only start with `md` are rejected. |
| rejects "page.html" | HTML files aren't treated as Markdown. |

### `isHostableFileName`: checks that a file can be hosted at all ![add/host-markdown-files](./badges/add_host-markdown-files.svg)

| Test | What it checks |
|---|---|
| accepts page.html | HTML files can be hosted. |
| accepts page.htm | So can `.htm` files. |
| accepts notes.md | So can Markdown files. |
| rejects "" | An empty name is rejected. |
| rejects "notes.txt" | Other file types are rejected. |
| rejects "notes.md.exe" | Only the real extension counts. |

### `validateHtml`: checks the uploaded HTML or Markdown

| Test | What it checks |
|---|---|
| accepts ordinary HTML | Normal HTML passes. |
| rejects an empty string | Gives "That file is empty." |
| rejects whitespace only | Spaces, tabs and newlines only count as empty. |
| rejects null bytes | Gives "That file contains characters that cannot be stored." (Postgres can't store them in text). |
| accepts exactly the maximum length | 1,500,000 characters is allowed. |
| rejects one character over the maximum length | 1,500,001 characters gives "File is too large (max 1.5 MB)." |
| checks for null bytes before size | A file that is both too large and has null bytes gets the null-byte message. |

### `validateKeypass`: checks a keypass

| Test | What it checks |
|---|---|
| accepts 4 characters | The minimum length is allowed. |
| accepts 200 characters | The maximum length is allowed. |
| rejects 3 characters | Gives "Keypass must be at least 4 characters." |
| rejects an empty keypass | Gives the same message. |
| rejects 201 characters | Gives "Keypass must be 200 characters or fewer." |
| measures length after trimming | Spaces around the keypass don't count toward the length. |

### Database queries

**`listPages`: the pages shown on a user's dashboard**

| Test | What it checks |
|---|---|
| returns an empty list for a user with no pages | A new user gets an empty list. |
| returns only the user's own pages, newest first ![add/sort-page-cards](./badges/add_sort-page-cards.svg) | Alice sees only her pages, newest first, never Bob's. Also checks the date label format, such as `Mar 2, 2026, 2:05 PM UTC`, and the exact timestamp used for sorting, such as `2026-03-02T14:05:00.000Z`. |
| gives the exact time each page was added, finer than its label ![add/sort-page-cards](./badges/add_sort-page-cards.svg) | Two pages added in the same minute have the same label, but their timestamps, down to the millisecond, tell them apart, so sorting by date is exact. |
| does not return the HTML | The page content isn't loaded for the list. |

**`getOwnedPage`: checks that a user owns a page**

| Test | What it checks |
|---|---|
| returns the page id when the user owns it | The owner gets the page. |
| returns null when another user owns the page | Alice gets nothing for Bob's page. |
| returns null when the page does not exist | An unknown ID gets nothing. |

**`getPageForAccess`: loads a page for a visitor**

| Test | What it checks |
|---|---|
| returns the fields needed to unlock and serve the page | Returns the ID, file name, HTML and keypass. |
| works for any owner, since visitors are not signed in | A visitor can load any user's page (the keypass protects it, not the owner). |
| returns null when the page does not exist | An unknown ID gets nothing. |

---

## 3. Server actions

**File:** `src/app/actions/pages.test.ts`
**Tests:** `src/app/actions/pages.ts`, the server functions the forms call: upload, delete, change keypass, and unlock.
**Setup:** the in-memory PGlite database with users `alice` and `bob`. Alice is signed in unless a test says otherwise. `getCurrentUser`, `cookies()`, `headers()`, `redirect()` and `revalidatePath()` are replaced with test versions. The auth check itself (`requireUser`) is the real one.

### `uploadPage`: hosts a new page

| Test | What it checks |
|---|---|
| redirects to sign-in when not signed in, and stores nothing | A signed-out user is sent to `/sign-in` and no page is saved. |
| stores the page for the signed-in user | The page is saved under Alice's account with a UUID, the dashboard is refreshed, and the result is `{ ok: true }`. |
| stores Markdown source unchanged ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | `notes.md` is saved with its Markdown source exactly as uploaded, not converted to HTML. |
| strips any path from the file name | `C:\Users\me\report.html` is saved as `report.html`. |
| trims the keypass before storing it | Spaces around the keypass are removed before saving. |
| rejects a missing file name ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | Gives "Choose an .html or .md file." |
| rejects an empty file name ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | Gives "Choose an .html or .md file." |
| rejects a file that is not HTML or Markdown ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | `notes.txt` gives "Choose an .html or .md file." |
| rejects empty HTML | Gives "That file is empty." |
| rejects HTML with null bytes | Gives "That file contains characters that cannot be stored." |
| rejects HTML over 1.5 MB | Gives "File is too large (max 1.5 MB)." |
| rejects a short keypass | Gives "Keypass must be at least 4 characters." |
| rejects a missing keypass | Gives "Keypass must be at least 4 characters." |
| rejects a keypass over 200 characters | Gives "Keypass must be 200 characters or fewer." |

Every rejected upload also checks that nothing was saved and the dashboard wasn't refreshed.

### `deletePage`: removes a page

| Test | What it checks |
|---|---|
| redirects to sign-in when not signed in, and deletes nothing | A signed-out user is sent to `/sign-in` and the page stays. |
| deletes the user's own page | The page is removed and the dashboard is refreshed. |
| does not delete another user's page | Alice can't delete Bob's page. She gets "That page was not found." and the page stays. |
| reports a page that does not exist | An unknown ID gives "That page was not found." |
| rejects an id that is not a UUID | A malformed ID gives "That page was not found." |
| leaves the user's other pages alone | Deleting one page doesn't touch the user's other pages. |

### `updateKeypass`: changes a page's keypass

| Test | What it checks |
|---|---|
| redirects to sign-in when not signed in, and changes nothing | A signed-out user is sent to `/sign-in` and the keypass stays. |
| updates the keypass of the user's own page | The trimmed keypass is saved, the "updated" time moves forward, and the dashboard is refreshed. |
| does not update another user's page | Alice can't change Bob's keypass. She gets "That page was not found." |
| reports a page that does not exist | An unknown ID gives "That page was not found." |
| rejects an id that is not a UUID | A malformed ID gives "That page was not found." |
| rejects a keypass that is too short | `abc` gives "Keypass must be at least 4 characters." and the keypass stays. |
| rejects a keypass that is only spaces | Spaces only give the same message. |
| rejects a keypass that is too long | 201 characters gives "Keypass must be 200 characters or fewer." |

### `unlockPage`: lets a visitor in with the keypass

| Test | What it checks |
|---|---|
| does not require the visitor to be signed in | Visitors don't need an account, and their sign-in status isn't checked. |
| sets a valid access cookie and redirects to the view | The right keypass sets a working access cookie and sends the visitor to `/p/<id>/view`. |
| sets the cookie with the expected options | The cookie can't be read by JavaScript (`httpOnly`), uses `sameSite: "lax"`, only applies to that page's path, and lasts 12 hours. |
| marks the cookie secure in production | In production, the cookie is only sent over HTTPS. |
| trims the keypass the visitor typed | Spaces around the typed keypass are ignored. |
| rejects a wrong keypass after a delay, without setting a cookie | A wrong keypass gives "That keypass does not match this page." after a 400 ms delay that slows down guessing. No cookie is set. |
| is case-sensitive | `open sesame` doesn't open a page whose keypass is `Open Sesame`. |
| gives the same answer for a missing page as for a wrong keypass | An unknown page gets the same message and delay as a wrong keypass, so visitors can't tell which pages exist. |
| rejects an id that is not a UUID | A malformed ID gives "That page was not found." with no cookie. |
| rejects a missing id | A form without a page ID gives "That page was not found." with no cookie. |
| after too many wrong keypasses: refuses even the right keypass, without setting a cookie ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | After 5 wrong keypasses, every try gives "Too many wrong keypasses for this page. Try again in 1 minute." |
| after too many wrong keypasses: still lets other visitors in, and the same visitor into other pages ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | Another IP address can unlock the page, and the refused visitor can unlock a different page. |
| after too many wrong keypasses: accepts tries again once the owner sets a new keypass ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | The new keypass works at once. |
| after too many wrong keypasses: stays in force when the keypass change is rejected ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | A keypass that is too short, or a change by another user, doesn't clear the limit. |
| after too many wrong keypasses: doesn't stop the owner from deleting the page ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | The page and its counts are removed. |
| doesn't count right keypasses, and they clear the visitor's wrong ones ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | Three rounds of 4 wrong keypasses and the right one are never refused. |
| issues a cookie that stops working once the owner changes the keypass | A visitor's cookie stops working when the owner changes the keypass. |

The 400 ms delay is skipped in the tests so they stay fast. The tests still check that the delay is requested.

---

## 4. View Route Handler

**File:** `src/app/p/[id]/view/route.test.ts`
**Tests:** `src/app/p/[id]/view/route.ts`, which sends the hosted HTML, or the rendered Markdown, to a visitor who has unlocked the page.
**Setup:** the in-memory PGlite database with one page owned by `alice`. `cookies()` is replaced with a test version. The handler is called directly with a `Request`.

### With a valid access cookie

| Test | What it checks |
|---|---|
| serves the stored HTML unchanged | The response is `200` and its body is exactly the uploaded HTML. |
| sends the expected security headers | The response has exactly these headers and no others: `Content-Type` (HTML, UTF-8), `Content-Disposition: inline`, the sandbox `Content-Security-Policy`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex`. |
| sandboxes the page without allow-same-origin | The hosted page runs in a sandbox. It can't act as the app (read its cookies or call its APIs) or navigate the visitor's whole tab. |

### Markdown pages ![add/host-markdown-files](./badges/add_host-markdown-files.svg)

| Test | What it checks |
|---|---|
| serves Markdown rendered as an HTML document | A `.md` page returns `200` with a complete HTML document: the file name as title, and formatted headings and bold text. |
| sends the same headers as HTML pages, but with a sandbox that blocks scripts | The response has exactly the same headers as an HTML page, except that the sandbox doesn't allow scripts, forms or pop-up dialogs. |
| redirects to the keypass gate without a cookie | Markdown pages are protected by the keypass too. |

### Without a valid access cookie

Each of these redirects the visitor (status `307`) to the keypass screen at `/p/<id>`, without sending the HTML.

| Test | What it checks |
|---|---|
| redirects to the keypass gate when there is no cookie | A visitor who never unlocked the page is redirected. |
| redirects when the cookie is garbage | A made-up cookie value is redirected. |
| redirects when the cookie was issued for another page | A cookie for another page doesn't work here. |
| redirects when the keypass has changed since the cookie was issued | A cookie from before a keypass change doesn't work. |
| redirects when the cookie has expired | A cookie older than 12 hours doesn't work. |

### Unknown pages

| Test | What it checks |
|---|---|
| shows the not-found page for an id that is not a UUID | A malformed ID returns `404` with the "Page not found" page and its "Back home" link. |
| shows the not-found page for a page that does not exist | An unknown ID returns the same `404` page, even with a valid cookie for another page. |
| sends the not-found page as uncached HTML that cannot run scripts | The "Page not found" response has exactly the expected headers, including a `Content-Security-Policy` that blocks all scripts. |

---

## 5. Client components

**Files:** `src/components/keypass-gate.test.tsx`, `src/components/auth-screen.test.tsx`, `src/components/dashboard.test.tsx`
**Tests:** the React components users interact with, rendered in a simulated browser (jsdom). The tests click and type like a user would, using React Testing Library and user-event.
**Setup:** the server actions, the auth client (`@/lib/auth-client`), the Next.js router and the toast messages (`sonner`) are replaced with test versions, so these tests only check the components themselves. The server side is covered in areas 3 and 4.

### Keypass gate

**File:** `src/components/keypass-gate.test.tsx`
**Tests:** `src/components/keypass-gate.tsx`, the locked-page screen where a visitor enters the keypass.

| Test | What it checks |
|---|---|
| shows which file is locked | The dialog "This page is locked" says "Enter the keypass to open report.html." |
| renders a password field with no error | The keypass field hides what's typed, is required, and isn't marked as invalid. No error is shown. |
| has no close button | The dialog can't be closed without the keypass. |
| sends the page id and keypass to unlockPage | Submitting sends the page ID and typed keypass to the `unlockPage` server action. |
| shows the error returned by unlockPage | A wrong keypass shows the error message, and the field is marked as invalid. |
| clears the error when the visitor types again ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | Typing in the keypass field removes the error message and the invalid mark. |
| shows the error again after a second wrong keypass ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | A second wrong keypass shows the same message again. |
| disables the button while checking | While the keypass is being checked, the button says "Checking…" and can't be clicked. It goes back to "Open page" afterwards. |

### Sign-in and sign-up screen

**File:** `src/components/auth-screen.test.tsx`
**Tests:** `src/components/auth-screen.tsx`, used by the `/sign-in` and `/sign-up` pages.

**Sign-in mode**

| Test | What it checks |
|---|---|
| shows the sign-in form without a name field | Shows "Welcome back", has no name field, lets the browser fill in a saved password, and links to "Create an account". |
| signs in with the trimmed email and goes home | Sends the email (without surrounding spaces) and password, then goes to the dashboard (`/`). |
| does not trim the password | Spaces in the password are kept, because they can be part of it. |
| shows the error message and stays on the page | A failed sign-in shows the error, such as "Invalid email or password", and doesn't leave the page. |
| shows a fallback message when the error has none | An error with no message shows "Something went wrong. Try again." |
| clears the previous error when submitting again | The old error disappears when the user tries again. |
| clears the error when the Email field is edited ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | The error stays when the field is only clicked, and disappears when the user types in it. |
| clears the error when the Password field is edited ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | The same, for the password field. |
| disables the button while signing in | While signing in, the button says "Please wait…" and can't be clicked. |

**Sign-up mode**

| Test | What it checks |
|---|---|
| shows the sign-up form with a name field | Shows "Create your account", has a required name field, suggests a new password, and links to "Sign in". |
| signs up with the trimmed name and email and goes home | Sends the name, email and password, with spaces removed from the name and email, then goes to the dashboard. |
| shows the error message when sign-up fails | A failed sign-up, such as "User already exists", shows the error and doesn't leave the page. |

### Dashboard

**File:** `src/components/dashboard.test.tsx`
**Tests:** `src/components/dashboard.tsx`, the signed-in user's home page: the upload form and the list of hosted pages.

**Page layout**

| Test | What it checks |
|---|---|
| shows the signed-in user's email | The header shows the user's email. |
| shows an empty state when there are no pages ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | With no pages: "Nothing hosted yet." and "Upload an HTML or Markdown file to get a share link." |
| uses the singular for one page | One page shows "1 hosted file", not "1 hosted files". |
| lists every page | Two pages show "2 hosted files" and both file names. |
| keeps the upload card outside the list of pages ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) | The page cards are in a list named "Hosted pages". The upload card is in its own panel, and neither one is inside the other. |
| scrolls the list of pages instead of the whole page, on every screen size ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) | The dashboard is exactly one screen tall and doesn't scroll, but the list does, on narrow screens too. jsdom has no layout, so this test checks the CSS classes. The end-to-end tests check the real scrolling. |
| gives both scroll areas the slim scrollbar ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) | The list and the upload card's panel use the `scrollbar-slim` style, a 4 px scrollbar. |
| signs out and goes to the sign-in page | "Sign out" signs the user out and goes to `/sign-in`. |

**Sorting** ![add/sort-page-cards](./badges/add_sort-page-cards.svg)

The tests use three pages added in this order: `banana.html`, `apple.html`, `cherry.md`. The order of the pages themselves is tested in [7. Sorting pages](#7-sorting-pages); these tests check the controls and the list. The choice is saved in the browser's localStorage (`shareable.pageSort`), which is cleared before every test.

| Test | What it checks |
|---|---|
| has no sort controls with no pages or a single page | The "Sort pages" group isn't shown with fewer than two pages. |
| shows the sort controls once there are two pages | With two pages, the group has a "Sort by" menu and an "Order" menu. |
| starts with the newest page first | "Date added" and descending are selected, and the list shows cherry, apple, banana. |
| sorts by date added, oldest first | "Ascending (oldest first)" shows banana, apple, cherry. |
| sorts by file name, A to Z and Z to A | "File name" with "Ascending (A–Z)" shows apple, banana, cherry; "Descending (Z–A)" reverses it. |
| names each order in terms of what is being sorted | "Sort by" offers "Date added" and "File name". The order options read "Ascending (oldest first)" and "Descending (newest first)" for dates, and "Ascending (A–Z)" and "Descending (Z–A)" for names. |
| keeps the chosen direction when switching what to sort by | Changing "Sort by" keeps ascending or descending as it was. |
| keeps the chosen order when the list refreshes with a new page | After an upload refreshes the list, the choice stays, and the new page `avocado.html` shows in name order. |
| goes back to the top of the list when the order changes | Changing the sort scrolls the list back to the top. |
| remembering the choice: saves the choice in the browser | Each change is saved in localStorage, such as `{"key":"name","order":"asc"}`. |
| remembering the choice: starts with the saved choice | With "File name, ascending" saved, the dashboard opens with those selected and the cards in name order. |
| remembering the choice: keeps the choice when the dashboard is opened again | After choosing oldest first and closing the dashboard, opening it again still shows oldest first. |
| remembering the choice: keeps the choice even while there are too few pages to show the controls | With only one page the controls are hidden, but the choice comes back when there are enough pages again. |
| remembering the choice: starts newest first when the saved choice is damaged | Text that isn't valid gives the default. |
| remembering the choice: starts newest first when the saved choice is an unknown sort | A sort the app doesn't know, such as by size, gives the default. |
| remembering the choice: starts newest first when the saved choice is an unknown order | An order the app doesn't know gives the default. |
| remembering the choice: follows a choice made in another tab | When another tab saves a new choice, the open dashboard switches to it. |
| remembering the choice: still sorts when the browser won't save the choice | If the browser refuses to save, as in some private-browsing modes, sorting still works; nothing is saved. |
| keeps each card's own details with it when reordered | After sorting, the first card shows `apple.html` with its own "Added" date. |

**Search** ![add/search-page-cards](./badges/add_search-page-cards.svg)

The tests use three pages added in this order: `sales-report.html`, `notes.md`, `team-report.html`. Which file names match is tested in [8. Searching pages](#8-searching-pages); these tests check the field, the 500 ms wait and the list. They use a fake clock, so the wait is checked to the millisecond.

| Test | What it checks |
|---|---|
| has no search field when there are no pages | With no pages there is neither a search field nor the "no match" message. |
| starts with an empty field and every page listed | Nothing is filtered until the user types. |
| searches 500 ms after the last character, not before | After 499 ms every page is still listed. After 500 ms only `notes.md` is. |
| starts the 500 ms again with every character | Typing with 400 ms pauses doesn't search. The search runs 500 ms after the last character. |
| keeps the current results while the next text is being typed | The earlier results stay until the new search runs. |
| shows a message instead of the list when no file name contains the text | After 500 ms "No file names contain the text typed" replaces the list, and the field keeps its text. |
| also finds file names that sound like the text, after the same wait | 500 ms after typing `riport`, both report pages are listed, without the message. |
| marks the matched text in each file name, once the search has run | After 500 ms, `port` is marked in both report names, which otherwise read the same. Clearing the search removes the marks. |
| marks the word that sounds like the text | `riport` marks `report`. |
| cuts off long file names, except while they have marks to show | A long name is cut off as usual, but wraps while it has a mark, so the mark is never hidden. |
| lists every page again once the field is cleared | 500 ms after clearing the field, every page is back and the message is gone. |
| also works with a single page | One page can be filtered out and found again. |
| sorts the pages found | Changing the order sorts the results and keeps the search. |
| keeps searching when the list refreshes | After a refresh, a new page is listed only if its name contains the text. |
| shows the message when the last page found is removed | Other pages exist, but none match, so the message is shown. |
| goes back to the top of the list when the search runs, and only then | The list keeps its scroll position until the search runs, then starts from the top. |

**Upload card folding** ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg)

jsdom has no `matchMedia`, so the tests use a stand-in that reports a narrow or wide screen and can switch between them. jsdom also has no layout, so every element is 0 px tall. The tests give the list of pages made-up heights instead, so that it either fits or needs scrolling.

| Test | What it checks |
|---|---|
| on a wide screen, shows the whole card and its title can't fold it | The title "Upload a page" is plain text, not a button, and the description, file field and "Host page" button are shown. |
| on a narrow screen, starts unfolded, with the title as a toggle, when the page cards fit | The title is a button with `aria-expanded="true"`. Its `aria-controls` points at the part that holds the form. The whole form is shown. |
| on a narrow screen, folds and unfolds the card when its title is clicked | Clicking the title hides the description and the form, but the title and the list of pages stay visible. Clicking it again shows them. |
| can be folded and unfolded with the keyboard | With the title focused, Enter folds the card and Space unfolds it. |
| keeps what was typed while folded | A keypass typed before folding is still there after unfolding. |
| shows the whole card again when a folded narrow screen becomes wide | If the window becomes wide while the card is folded, the whole form shows again and the title stops being a button. |
| starting folded: on a narrow screen, starts folded when the page cards wouldn't fit beside the open card | When the list would need scrolling with the card open, the card starts folded and the list is shown. |
| starting folded: on a narrow screen, starts unfolded when there are no pages | With no pages, the card starts open. |
| starting folded: on a wide screen, never folds, even when the list needs scrolling | The title isn't a toggle and the whole form is shown. |
| starting folded: can be unfolded, and stays unfolded when the list changes | A card that started folded opens when its title is clicked, and stays open when a new page is added. |
| starting folded: doesn't fold the card when an upload makes the list too long | If the card was open and a new page makes the list need scrolling, the card stays open. |
| starting folded: applies the same rule each time a wide screen becomes narrow | Each time a wide window becomes narrow, the card is folded if the list would need scrolling, and left open if it wouldn't. |
| offers the toggle once a wide screen becomes narrow | If a wide window becomes narrow, the title becomes a button, expanded. |

**Upload form**

| Test | What it checks |
|---|---|
| shows the chosen file name ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | The hint "Max 1.5 MB. .html, .htm or .md" is replaced by the chosen file's name. |
| reads the file and sends its HTML, name and keypass to uploadPage | The file's contents, name and keypass are sent to the `uploadPage` server action, without the file itself. |
| accepts .htm files with an uppercase extension | `REPORT.HTM` is accepted. |
| sends a Markdown file's source and name to uploadPage ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | The source of `notes.md` is sent as-is, even when the browser reports no file type. |
| lets the file picker offer HTML and Markdown files ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | The file picker includes `.html`, `.htm` and `.md`. |
| rejects a file that is not HTML or Markdown without calling the server ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | `notes.txt` shows "Only .html and .md files can be hosted." and nothing is sent. |
| rejects an empty file without calling the server ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | An empty file shows "Choose an .html or .md file." and nothing is sent. |
| shows the server's error | An error from the server, such as "File is too large (max 1.5 MB).", is shown. |
| confirms, resets the form and refreshes after a successful upload ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | After a successful upload: one "Page hosted." message, the form is cleared, the file hint is back, and the list refreshes. |
| shows a pending state while uploading | While uploading, the button says "Uploading…" and can't be clicked. |

**Upload form: after a failed upload** ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg)

Each test starts by trying to upload `notes.txt`, which shows "Only .html and .md files can be hosted."

| Test | What it checks |
|---|---|
| keeps the keypass and clears the old file name | The typed keypass is still there, and the file hint is back instead of `notes.txt`, because the file field is empty again. |
| keeps the error when the user clicks without changing anything | Clicking on the page or in the keypass field doesn't remove the error. |
| clears the error when another file is chosen | Choosing a new file removes the error and shows the new file's name. |
| clears the error when the keypass is edited | Typing in the keypass field removes the error. |
| shows the same error again when the next upload fails too | A second failed upload shows the message again. |

**Page row: viewing**

| Test | What it checks |
|---|---|
| shows the file name and when it was added | The row shows `report.html` and "Added Mar 2, 2026, 2:05 PM UTC". |
| hides the keypass until shown, and can hide it again | The keypass is hidden at first. "Show keypass" reveals it and "Hide keypass" hides it again. |

**Page row: copying**

| Test | What it checks |
|---|---|
| copies the keypass | "Copy keypass" copies the keypass and shows "Keypass copied." |
| copies the share link | "Share link" copies `<site>/p/<id>` and shows "Link copied." |
| reports when the clipboard is unavailable | If copying fails, "Could not copy to the clipboard." is shown. |

**Page row: changing the keypass**

| Test | What it checks |
|---|---|
| enables the button only once 4 non-space characters are typed | "Set keypass" stays disabled until the new keypass has at least 4 characters, not counting spaces around it. |
| saves the new keypass, clears the field and refreshes | The new keypass is sent to the `updateKeypass` server action. Then "Keypass updated." is shown, the field is cleared, and the page refreshes. |
| shows the server's error and keeps what was typed | A server error is shown, and the typed keypass stays so the user can fix it. |

**Page row: removing**

| Test | What it checks |
|---|---|
| asks for confirmation before deleting | "Remove" opens "Remove this page?", which warns that the share link will stop working. Nothing is deleted yet. |
| does nothing when cancelled | "Cancel" closes the dialog without deleting. |
| deletes the page when confirmed | Confirming sends the page ID to the `deletePage` server action, shows "Page removed." and refreshes the list. |
| reports a failed delete | A server error is shown and the list isn't refreshed. |

---

## 6. Markdown rendering

![add/host-markdown-files](./badges/add_host-markdown-files.svg) (every test in this section)

**File:** `src/lib/markdown.test.ts`
**Tests:** `src/lib/markdown.ts`, which turns a hosted `.md` file into a complete HTML document.
**Setup:** no database and no mocks.

| Test | What it checks |
|---|---|
| returns a complete HTML document titled with the file name | The result has a doctype, UTF-8 charset, the file name as title, and the formatted text. |
| escapes the file name in the title | A file name containing HTML can't break out of the `<title>`. |
| renders tables | Pipe tables become HTML tables. |
| escapes HTML inside code blocks | HTML in a code block is shown as text. |
| keeps inline HTML | HTML such as `<details>` in a Markdown file still works. |
| gives headings GitHub-style ids, numbering repeats | `## Usage` gets the id `usage`, and a second one `usage-1`, so links such as `[Usage](#usage)` work. |
| starts heading numbering afresh for each page | Headings of one page don't affect the ids of the next. |
| renders task lists as disabled checkboxes | `- [ ]` and `- [x]` become unchecked and checked boxes. Normal list items don't change. |
| links full URLs but not file names | `https://example.com` becomes a link, but `README.md` doesn't, although `.md` is also a web domain. |
| does not turn javascript: URLs into links | `[click](javascript:…)` doesn't become a link. |
| survives extremely deep nesting | 100,000 nested quotes render without an error, so a hostile file can't crash the view. |

Blocking scripts is the browser's job, through the sandbox header. The end-to-end tests check it.

---

## 7. Sorting pages

![add/sort-page-cards](./badges/add_sort-page-cards.svg) (every test in this section)

**File:** `src/lib/sort-pages.test.ts`
**Tests:** `src/lib/sort-pages.ts`, which puts the dashboard's page cards in the order the user picks (by date added or by file name, ascending or descending), and turns that choice into the text saved in the browser and back.
**Setup:** no database and no mocks. Most tests use `banana.html`, `apple.html` and `cherry.md`, added in that order.

| Test | What it checks |
|---|---|
| by date added: puts the newest first in descending order | Gives cherry, apple, banana. |
| by date added: puts the oldest first in ascending order | Gives banana, apple, cherry. |
| by date added: uses the exact time, down to the millisecond | Two pages 1 ms apart are put in the right order both ways. |
| by date added: orders pages added at the same moment by file name, in the same direction | Ties are broken by name: A–Z when ascending, Z–A when descending. |
| by file name: goes from A to Z in ascending order | Gives apple, banana, cherry. |
| by file name: goes from Z to A in descending order | Gives cherry, banana, apple. |
| by file name: ignores upper and lower case | `Alpha.html`, `beta.html`, `GAMMA.html` sort as if all were lowercase. |
| by file name: compares numbers by value, so page-2 comes before page-10 | Gives `page-1.html`, `page-2.html`, `page-10.html`. |
| by file name: orders pages with the same name by date added, in the same direction | Two `report.html` pages are ordered oldest first when ascending, newest first when descending. |
| gives the same result whatever order the pages arrive in | Pages with the same name and time are ordered by id, so the result doesn't depend on the input order. |
| returns a new array and leaves the original as it was | The input array isn't changed. |
| handles an empty list and a single page | Both come back unchanged. |
| defaults to newest first | The default sort is by date added, descending. |

**Saving the sort choice**

| Test | What it checks |
|---|---|
| reads back every choice it saved | All four combinations of sort and order come back unchanged after saving and reading. |
| saves only the sort and the order | Anything else in the choice isn't saved. |
| gives the default, newest first, for nothing saved | No saved choice gives the default. |
| gives the default, newest first, for an empty string | So does an empty value. |
| gives the default, newest first, for text that isn't JSON | So does damaged text. |
| gives the default, newest first, for JSON that isn't an object | So does a number such as `42`. |
| gives the default, newest first, for null | So does `null`. |
| gives the default, newest first, for an unknown sort | So does a sort the app doesn't know, such as `size`. |
| gives the default, newest first, for an unknown order | So does an order the app doesn't know. |
| gives the default, newest first, for a missing order | So does a choice without an order. |
| gives the default, newest first, for values of the wrong type | So do numbers or booleans instead of text. |

---

## 8. Searching pages

![add/search-page-cards](./badges/add_search-page-cards.svg) (every test in this section)

**File:** `src/lib/search-pages.test.ts`
**Tests:** `src/lib/search-pages.ts`, which keeps the pages whose file name contains the text typed in the dashboard's search field, or words that sound like it.
**Setup:** no database and no mocks.

| Test | What it checks |
|---|---|
| finds text at the start of the file name | `note` finds `notes.md`. |
| finds text at the middle of the file name | `port` finds `sales-report.html` and `Report 2026.html`. |
| finds text at the end, including the extension of the file name | `.md` finds `notes.md`. |
| finds text at the whole name of the file name | `index.htm` finds `index.htm`. |
| finds nothing when no file name contains the text | `budget` gives an empty list. |
| needs the characters together and in order | `report sales` and `nts` find nothing. |
| ignores upper and lower case, both ways | `REPORT` finds `sales-report.html`, and `readme` finds `README.MD`. |
| ignores accents, both ways | `relatorio` finds `relatório.html`, and `relatório` finds `relatorio.html`. |
| matches accented names however the accents are stored | A name with its accents stored as separate characters, as macOS does, is found too. |
| ignores spaces around the text | `  notes ` finds `notes.md`, and `report 2026` finds `Report 2026.html`. |
| keeps every page with no text | An empty search filters nothing. |
| keeps every page with only spaces | So does a search with only spaces. |
| treats special characters as plain text | `a+b (1)` finds exactly that, and `.*` isn't a pattern. |
| looks only at the file name | The keypass and the date aren't searched. |
| keeps every page with the same matching name | Two pages called `a.html` are both found. |
| by sound: (text) finds (file name) (7 tests) | `fone` finds `phone-list.html`, `phone` finds `fone-list.html`, `nolej` finds `Knowledge Base.md`, `kustomer` finds `big_customer.html`, `riport` finds `TeamReport.html`, `ifone` finds `iPhone.html` and `rilatorio` finds `Relatório.html`. |
| by sound: finds both the same text and the same sound, in the order given | `phone` finds `fone.html` and `phone.html`. |
| by sound: needs several words together and in order | `sails riport` finds `sales-report.html`, but not `report-sales.html` or `sales-team-report.html`. |
| by sound: compares numbers and the extension as they are | `fone 2026` doesn't find `phone-2025.html`, and `fone-2026.md` finds only the `.md` file. `hotmail` doesn't match `html`. |
| by sound: finds a longer word from its start once enough is typed | `fonet` finds `phonetic.html`, but `fone` doesn't find `finance.html`. |
| by sound: doesn't compare very short words by sound | `no` doesn't find `new.html` or `knee.html`. |
| by sound: doesn't find words that sound different | `data` doesn't find `todo.html` or `date.html`, and `fone` doesn't find `bone.html`. |
| leaves the original list as it was, and handles an empty one | The input array isn't changed, and no pages gives no pages. |

### Finding the matched parts of a file name

Also in `src/lib/search-pages.test.ts`. `findMatches` gives the parts of a file name that the dashboard puts a bubble around. Below, [brackets] show those parts.

| Test | What it checks |
|---|---|
| marks (what) (14 tests) | Text matches mark only the text typed, every time it occurs: `sales-re[port].html`, `[report]-old-[report].md`. Sound matches mark the whole word: `fone` gives `[phone]-list.html`. Several words are one match: `sails riport` gives `my-[sales-report].md`. Also covers capitals, the extension, joined words (`Team[Report].html`), numbers, accents and emoji. |
| includes accents that are stored separately | With accents stored as separate characters, as macOS does, the accent stays inside the mark. |
| marks nothing with (text) (3 tests) | No text, only spaces, and text that isn't found give no marks. |

### Comparing words by sound

**File:** `src/lib/phonetic.test.ts`
**Tests:** `src/lib/phonetic.ts`, which turns a word into a key for how it sounds in English. Words with the same key count as sounding alike.

| Test | What it checks |
|---|---|
| gives (word) and (word) the same key (20 tests) | phone/fone, photo/foto, night/nite, knowledge/nolej, write/rite, quick/kwik, schedule/skedule, customer/kustomer, invoice/invoise, budget/bujet, report/riport, sales/sails, calendar/calender, success/sukses, station/stashun, technique/teknik, table/tabel, coffee/coffy, address/adress, john/jon. |
| gives (word) and (word) different keys (7 tests) | data/todo, data/date, report/repeat, notes/nodes, phone/bone, sales/shells, budget/bucket. |
| has no key for (text) (4 tests) | Abbreviations without vowels (`html`), numbers, other alphabets and empty text can't be compared by sound. |
| counts the consonant sounds, not the letters | `phone` has 2 and `know` has 1. |

---

## 9. Auth checks

![refactor/auth-checks](./badges/refactor_auth-checks.svg) (every test in this section)

**File:** `src/lib/auth-guard.test.ts`
**Tests:** `src/lib/auth-guard.ts`, the checks that every page and Server Action that depends on who is signed in calls first.
**Setup:** no database. `getCurrentUser` and `redirect()` are replaced with test versions.

| Test | What it checks |
|---|---|
| `requireUser`: returns the signed-in user | The caller gets the user's ID, name and email. |
| `requireUser`: redirects to sign-in when not signed in | Goes to `/sign-in`. |
| `requireUser`: checks the session again on every call | An earlier success isn't remembered once the session has ended. |
| `requireSignedOut`: lets signed-out visitors through | Nothing happens, so the sign-in or sign-up page is shown. |
| `requireSignedOut`: redirects signed-in users to the dashboard | Goes to `/`. |
| when the session can't be read: (guard) fails instead of letting anyone through (2 tests) | If reading the session fails, such as when the database is down, both checks fail with that error. |

---

## 10. Unlock limits

![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) (every test in this section)

**File:** `src/lib/unlock-limit.test.ts`
**Tests:** `src/lib/unlock-limit.ts`, which limits how many wrong keypasses can be tried on a page.
**Setup:** the in-memory PGlite database, with one user and one page. The tests set the date themselves, so no test waits.

### `takeUnlockTry`: counts a try, or refuses it

| Test | What it checks |
|---|---|
| uses the documented limits | 5 a minute and 20 a day per visitor, 100 a day per page. |
| accepts 5 tries a minute from one visitor, then refuses until the minute is over | Refused 1 ms before the minute is over, accepted when it is. |
| accepts 20 tries a day from one visitor, then refuses until the day is over | The same for the day, even with the tries spread over several minutes. |
| accepts 100 tries a day on one page, however many visitors they come from | After 100 visitors with one try each, a new visitor is refused until the day is over. |
| counts each visitor and each page separately | One visitor's tries don't affect another visitor or another page. |
| doesn't count or store refused tries, so they neither extend the wait nor use up the page | 10 refused tries change nothing in the database. |
| stores nothing for new visitors while the page is refusing everyone | Changing address doesn't fill the table. |
| lets no more than the limit through when tries arrive at the same moment | Of 30 tries sent together, exactly 5 are accepted. PGlite runs one query at a time, so this checks interleaved calls, not truly parallel ones. |
| removes counts that are over, for every page | Old rows are deleted when a page gets its first try in a while. |

### Clearing the counts

| Test | What it checks |
|---|---|
| `forgiveUnlockTries`: clears the visitor's tries and gives the page back only the right one | After a right keypass, the visitor starts afresh. The visitor's earlier wrong tries still count for the page. |
| `resetUnlockTries`: clears every count of that page and no other | Used when the owner sets a new keypass. |

### `visitorKey`: tells visitors apart

| Test | What it checks |
|---|---|
| is the same for the same address and different for others, without containing it | The IP address itself isn't stored. |
| depends on the secret, so addresses can't be looked up from the database | Another `BETTER_AUTH_SECRET` gives another key. |
| uses the last address, which the visitor can't make up | Addresses a visitor adds to `X-Forwarded-For` are ignored. |
| treats (two addresses) as one visitor (4 tests) | Addresses in one IPv6 /64 network, spellings of one IPv6 address, an IPv4 address written as IPv6, and missing or invalid addresses. |
| tells IPv6 /64 networks apart | Different networks are different visitors. |

### `tooManyTriesMessage`: what a refused visitor is told

| Test | What it checks |
|---|---|
| rounds a wait of (time) up to (text) (8 tests) | From "1 minute" to "24 hours", always rounded up, with the right singular and plural. |

## Not covered by unit tests

The first two items are covered by the end-to-end tests instead. See [e2e_tests.md](./e2e_tests.md).

- **Async Server Components:** `src/app/page.tsx` and `src/app/p/[id]/page.tsx`. Vitest can't render async Server Components (see `node_modules/next/dist/docs/01-app/02-guides/testing/vitest.md`).
- **The full user journey:** sign up → upload → unlock → view, with real cookies and the browser enforcing the sandbox.
- **`getCurrentUser` (`src/lib/session.ts`) and `getDb()` (`src/db/index.ts`):** these are thin wrappers around better-auth and the database driver. The tests replace them rather than test them.
