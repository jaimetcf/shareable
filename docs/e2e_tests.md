# End-to-End (E2E) Tests

The end-to-end tests run the real app in a real browser (Chromium) against the real Postgres database. They click and type like a user would. They cover what the unit tests can't (see "Not covered by unit tests" in [unit_tests_plan.md](./unit_tests_plan.md)):

- the async Server Component pages: the dashboard at `/` and the keypass screen at `/p/[id]`
- the full journey: sign up → upload → unlock → view, with real cookies
- the browser actually enforcing the sandbox on hosted pages

They use [Playwright](https://playwright.dev/). There are **50 tests in 5 files**.

| Area | Test file | Tests |
|---|---|---|
| [Accounts: sign-up, sign-in, sign-out](#accounts-sign-up-sign-in-sign-out) | `e2e_tests/auth.spec.ts` | 12 |
| [Dashboard: hosting and managing pages](#dashboard-hosting-and-managing-pages) | `e2e_tests/dashboard.spec.ts` | 16 |
| [Sharing: the keypass screen and viewing](#sharing-the-keypass-screen-and-viewing) | `e2e_tests/sharing.spec.ts` | 18 |
| [Sandbox: what a hosted page can't do](#sandbox-what-a-hosted-page-cant-do) | `e2e_tests/sandbox.spec.ts` | 1 |
| [Markdown: viewing hosted .md files](#markdown-viewing-hosted-md-files) | `e2e_tests/markdown.spec.ts` | 3 |

## Branch tags

A test that was added or changed on a feature branch has a badge with the branch name after its test name:

| Badge | Used for |
|---|---|
| ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | Red: fixes (branches that start with `fix/`) |
| ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | Green: all other changes |

A badge on a heading or at the top of a section means every test there was added on that branch. Tests without a badge are older than this convention.

To find every test of a change, search this file's Markdown source (not the rendered page) for the branch name. Each badge is an image in `docs/badges/`, with the branch name as its alternative text. A new branch needs its own image there.

## Before you run them

1. **Postgres must be running.** The tests use the Docker container `shareable-pg` (see "Local development" in the README) and the database in `DATABASE_URL` in `.env`.
2. **`.env` must have** `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL=http://localhost:3000`.
3. **The database schema must be up to date:** `npm run db:push`.
4. **Chromium must be installed for Playwright.** Run this once per machine, since browsers aren't stored in the repo:
   ```bash
   npx playwright install chromium
   ```
5. **Port 3000 should be free**, unless you want the tests to use an app you're already running there (see below).

> **Warning: the tests empty the database.** Before every run, all users, sessions, accounts and hosted pages in the `DATABASE_URL` database are deleted. Don't point `.env` at a database whose data you want to keep.

## How to run them

Run these commands from the project root.

| Command | What it does |
|---|---|
| `npm run test:e2e` | Builds the app (`npm run build`), then runs all E2E tests. Use this after changing app code. |
| `npx playwright test` | Runs all E2E tests against the existing build. Faster when only tests changed. |
| `npx playwright test e2e_tests/auth.spec.ts` | Runs one test file. |
| `npx playwright test -g "keypass"` | Runs only the tests whose name, or group name, contains the text. |
| `npx playwright test --headed` | Shows the browser while the tests run. |
| `npx playwright test --ui` | Opens Playwright's interactive UI to run, watch and step through tests. |
| `npx playwright test --debug` | Runs with the Playwright Inspector, pausing at each step. |
| `npx playwright show-report` | Opens the HTML report of the last run. |

Each test file on its own:

| Area | Command |
|---|---|
| Accounts | `npx playwright test e2e_tests/auth.spec.ts` |
| Dashboard | `npx playwright test e2e_tests/dashboard.spec.ts` |
| Sharing | `npx playwright test e2e_tests/sharing.spec.ts` |
| Sandbox | `npx playwright test e2e_tests/sandbox.spec.ts` |
| Markdown | `npx playwright test e2e_tests/markdown.spec.ts` |

When a test fails, Playwright saves a screenshot, a trace and a page snapshot in `test-results/`. Open a trace with `npx playwright show-trace <path to trace.zip>` to replay the test step by step. `test-results/` and `playwright-report/` are ignored by git.

The unit tests are separate: `npm run test:run` runs Vitest and doesn't touch the database. See [unit_tests_plan.md](./unit_tests_plan.md).

## How the tests are set up

| File | Purpose |
|---|---|
| `playwright.config.ts` | Settings: tests live in `e2e_tests/`, run in Chromium at `http://localhost:3000`, in parallel. It starts the app with `npm run start` (the production build) and stops it afterwards. If an app is already running on port 3000, such as `npm run dev`, the tests use it instead. |
| `e2e_tests/global-setup.ts` | Runs once before all tests and empties every table in the `DATABASE_URL` database. |
| `e2e_tests/fixtures.ts` | Gives each test its own made-up client IP address (see "Rate limiting" below). Every spec file imports `test` and `expect` from here, not from `@playwright/test`. |
| `e2e_tests/helpers.ts` | Shared steps: `newUser`, `signUp`, `signIn`, `hostPage` (uploads an HTML or Markdown file and returns its share link), `pageRow`, `unlock`, and `FORM_ERROR` (a locator for the app's error messages). |

**Why the production build?** It's what users get. It also exercises production-only behaviour, such as the access cookie's `secure` flag and Better Auth's rate limiting, which is off in development.

**Each test uses its own account.** Tests sign up a new user with a unique email, so they can run in parallel without affecting each other. "Visitors" are opened in a fresh browser context with no cookies, like a different person's browser.

**Rate limiting.** Better Auth allows 3 sign-up or sign-in attempts per 10 seconds per client IP address. It reads the address from the `X-Forwarded-For` header, which a proxy such as Vercel's sets in production. Locally there's no proxy, so all requests would share one limit and the tests would block each other. Each test therefore sends its own `X-Forwarded-For` address, as a separate visitor behind a proxy would. The limiter stays on, and a test checks that it still blocks a 4th attempt.

---

## Accounts: sign-up, sign-in, sign-out

**File:** `e2e_tests/auth.spec.ts`
**Pages tested:** `/`, `/sign-in` and `/sign-up` (async Server Components), and the Better Auth API.

### Signed-out visitors

| Test | What it checks |
|---|---|
| are sent from the dashboard to the sign-in page | Opening `/` while signed out goes to `/sign-in`, which shows "Welcome back". |
| can move between sign-in and sign-up | The "Create an account" and "Sign in" links switch between the two pages. |

### Sign-up

| Test | What it checks |
|---|---|
| creates an account and opens an empty dashboard | Filling in the form creates the account, signs the user in, and opens the dashboard with their email and "Nothing hosted yet." |
| rejects an email that already has an account | Signing up again with a used email shows an error and stays on `/sign-up`. |
| lets the browser stop a password shorter than 8 characters | The browser itself marks a 5-character password as too short. |

### Sign-in and sign-out

| Test | What it checks |
|---|---|
| signs out, then signs back in | "Sign out" goes to `/sign-in`, after which `/` is no longer reachable. Signing in again opens the dashboard. |
| shows an error for a wrong password | A wrong password shows an error and stays on `/sign-in`. |
| clears the sign-in error when the user edits a field ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | After a failed sign-in, typing in the password field removes the error. |
| shows an error for an unknown email | An email with no account shows an error and stays on `/sign-in`. |
| sends signed-in users away from the sign-in and sign-up pages | A signed-in user opening `/sign-in` or `/sign-up` is sent to `/`. |
| keeps the session in an httpOnly cookie | The session cookie exists and page scripts can't read it. |

### Rate limiting

| Test | What it checks |
|---|---|
| blocks a 4th sign-in attempt within 10 seconds from the same client | Three wrong-password attempts show the normal error. The 4th shows "Too many requests". |

---

## Dashboard: hosting and managing pages

**File:** `e2e_tests/dashboard.spec.ts`
**Page tested:** `/`, the dashboard (an async Server Component plus the client dashboard). Every test starts by signing up a new user.

### Hosting a page

| Test | What it checks |
|---|---|
| adds the page to the list | After uploading, the list shows "1 hosted file" and the row says when it was added, in UTC. |
| keeps the page after a reload | The page is really saved: it's still listed after reloading. |
| lists pages newest first | After uploading `first.html` then `second.html`, the list shows "2 hosted files" with `second.html` on top. |
| accepts .htm files | A `.htm` file is hosted. |
| accepts .md files ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | A Markdown file is hosted. |
| rejects a file that is not HTML or Markdown ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | `notes.txt` shows "Only .html and .md files can be hosted." and nothing is added. |
| after a failed upload, keeps the error and keypass until the user picks another file ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | After `notes.txt` is rejected, the file field and its file name are cleared but the keypass stays. Clicking around keeps the error. Choosing `notes.md` removes it, and the upload then works with the kept keypass. |
| editing the keypass clears the upload error ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | Moving the cursor in the keypass field keeps the error. Typing a character removes it. |
| rejects a file over 1.5 MB ![add/host-markdown-files](./badges/add_host-markdown-files.svg) | A file over 1.5 MB is sent to the server, which answers "File is too large (max 1.5 MB)." Nothing is added. |

### Managing a page

| Test | What it checks |
|---|---|
| shows and hides the keypass | The keypass is hidden at first and has the right value. "Show keypass" reveals it. |
| copies the keypass to the clipboard | "Copy keypass" puts the keypass on the real clipboard and shows "Keypass copied." |
| gives a share link on this site | "Share link" copies `http://localhost:3000/p/<id>`. |
| changes the keypass | "Set keypass" saves the new keypass, shows "Keypass updated.", updates the shown keypass and clears the field. |
| removes a page after confirmation | "Remove" asks "Remove this page?". Confirming shows "Page removed." and the list is empty. |
| keeps the page when removal is cancelled | "Cancel" closes the dialog and the page stays. |

### Privacy between users

| Test | What it checks |
|---|---|
| users only see their own pages | A second user, signed in at the same time in another browser, doesn't see the first user's page. |

---

## Sharing: the keypass screen and viewing

**File:** `e2e_tests/sharing.spec.ts`
**Pages tested:** `/p/[id]`, the keypass screen (an async Server Component), and `/p/[id]/view`, which serves the hosted HTML.
**Setup:** every test starts with an owner who has signed up and hosted `report.html` with the keypass `open sesame`. Visitors use a separate browser context with no account and no cookies.

### The keypass screen (`/p/[id]`)

| Test | What it checks |
|---|---|
| asks a visitor for the keypass without showing the page | The share link shows "This page is locked" for `report.html`, not the page's content. The tab title is "Locked page · Shareable". |
| cannot be closed with Escape | Pressing Escape doesn't close the keypass dialog. |
| tells search engines not to index it | The page has `<meta name="robots" content="noindex, nofollow">`. |
| rejects a wrong keypass | A wrong keypass shows "That keypass does not match this page.", stays on the keypass screen, and sets no access cookie. |
| clears the wrong-keypass error when the visitor types again ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | After a wrong keypass, typing in the field removes the error. |
| shows the not-found page for an unknown page | A share link for a page that doesn't exist shows "Page not found". |
| shows the not-found page for a malformed link | `/p/not-a-page-id` shows "Page not found". |
| shows the not-found page, with a 404, for the view of an unknown page | `/p/<unknown id>/view` returns HTTP 404 and shows "Page not found". "Back home" opens the dashboard. |
| shows the not-found page, with a 404, for the view of a malformed link | `/p/not-a-page-id/view` does the same. |

### Unlocking and viewing (`/p/[id]/view`)

| Test | What it checks |
|---|---|
| the right keypass opens the page | The right keypass goes to `/p/<id>/view` and shows the hosted page. |
| serves the HTML exactly as uploaded | The response body is exactly the uploaded HTML. |
| stores access in a cookie scripts cannot read, limited to that page | The access cookie `shareable_pass` is `httpOnly`, `SameSite=Lax`, only sent for `/p/<id>`, and expires in 12 hours. |
| goes straight to the page on a later visit | Opening the share link again skips the keypass screen. |
| sends a visitor without access back to the keypass screen | Opening `/p/<id>/view` directly, without unlocking, goes to the keypass screen. |
| access to one page does not open another | Unlocking one page doesn't open another page from the same owner. |
| the owner also needs the keypass | Being signed in as the owner doesn't skip the keypass screen. |

### Owner changes

| Test | What it checks |
|---|---|
| changing the keypass locks out visitors who already unlocked it | After the owner changes the keypass, a visitor who had unlocked the page is sent back to the keypass screen. The old keypass no longer works and the new one does. |
| removing the page breaks the share link | After the owner removes the page, the share link shows "Page not found", and so does the view URL, with HTTP 404, even with the visitor's old cookie. |

---

## Sandbox: what a hosted page can't do

**File:** `e2e_tests/sandbox.spec.ts`
**Tests:** that the browser really enforces the `Content-Security-Policy: sandbox` header on hosted pages. The unit tests can only check that the header is sent.

| Test | What it checks |
|---|---|
| a hosted page runs in a sandbox that cannot act as the app | A signed-in owner hosts and opens a "probe" page whose script tries things it must not do, and writes what happened into the page. The test checks that the script runs, but in an opaque origin (`null`) rather than the app's. It can't read the app's cookies or local storage (`SecurityError`), and can't call the app's API with the user's session (`TypeError`, blocked by the browser). It also checks the security headers and that the app's own pages still work normally. |

If someone adds `allow-same-origin` to the sandbox policy, this test fails: the probe then reports the app's origin instead of `null`.

---

## Markdown: viewing hosted .md files

![add/host-markdown-files](./badges/add_host-markdown-files.svg) (every test in this section)

**File:** `e2e_tests/markdown.spec.ts`
**Page tested:** `/p/[id]/view` for a hosted `.md` file.
**Setup:** each test signs up an owner who hosts `notes.md`. A visitor with no account then opens the share link, sees "Enter the keypass to open notes.md." and unlocks it.

| Test | What it checks |
|---|---|
| a visitor unlocks a Markdown file and sees it formatted | The heading, table, bold text and task-list checkboxes are shown as formatted content with the page's styles. The tab title is `notes.md`. |
| links to headings scroll to the section | Clicking `[the checklist](#checklist)` scrolls to the "Checklist" heading. |
| scripts in a Markdown file do not run | A `<script>` and an `onerror` handler in the file reach the page, but the browser blocks both. |

Unlike HTML pages, Markdown pages may not run scripts at all. If someone adds `allow-scripts` to the Markdown sandbox policy, the last test fails.

---

## Things the E2E tests found

These are current app behaviours that the tests record. None of them are failures, but you may want to change them.

1. **Missing pages answer `200`, not `404`, on `/p/<id>`.** The "Page not found" screen is streamed inside a `Suspense` boundary after the response has started, so the status code can't change. The page is `noindex`, so this mostly matters for monitoring.
2. **Rate limiting depends on a proxy.** Without a proxy setting `X-Forwarded-For`, for example `next start` exposed directly, Better Auth puts all clients in one shared bucket. Then 3 failed sign-ins per 10 seconds from anyone block sign-in for everyone. On Vercel the proxy sets the header, so this doesn't apply. If you ever self-host, configure `advanced.ipAddress` in `src/lib/auth.ts`.
3. **`next build` can stop when an AI coding agent runs it.** If the installed Next.js version has a known security advisory, `next build` and `next dev` stop with a "SecurityFatalError" the first time a coding agent runs them. Running the same command again within 5 minutes continues with a warning. In a normal terminal you get a prompt you can skip instead. This is an upgrade reminder, not an app or test failure. It happened on Next.js 16.4.0 and stopped after the upgrade to 16.5.1, but it will return if an advisory is published for the installed version. The fix is to upgrade Next.js. `npm run test:e2e` builds as a separate step, so a stopped build is easy to see. The reminder is controlled by `experimental.agentUpgrade` in `next.config.ts`.
