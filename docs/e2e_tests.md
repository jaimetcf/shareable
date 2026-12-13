# End-to-End (E2E) Tests

The end-to-end tests run the real app in a real browser (Chromium) against the real Postgres database. They click and type like a user would. They cover what the unit tests can't (see "Not covered by unit tests" in [unit_tests_plan.md](./unit_tests_plan.md)):

- the async Server Component pages: the dashboard at `/` and the keypass screen at `/p/[id]`
- the full journey: sign up → upload → unlock → view, with real cookies
- the browser actually enforcing the sandbox on hosted pages

They use [Playwright](https://playwright.dev/). There are **88 tests in 6 files**.

| Area | Test file | Tests |
|---|---|---|
| [Accounts: sign-up, sign-in, sign-out](#accounts-sign-up-sign-in-sign-out) | `e2e_tests/auth.spec.ts` | 13 |
| [Dashboard: hosting and managing pages](#dashboard-hosting-and-managing-pages) | `e2e_tests/dashboard.spec.ts` | 48 |
| [Sharing: the keypass screen and viewing](#sharing-the-keypass-screen-and-viewing) | `e2e_tests/sharing.spec.ts` | 20 |
| [Sandbox: what a hosted page can't do](#sandbox-what-a-hosted-page-cant-do) | `e2e_tests/sandbox.spec.ts` | 1 |
| [Markdown: viewing hosted .md files](#markdown-viewing-hosted-md-files) | `e2e_tests/markdown.spec.ts` | 3 |
| [Scrollbar: the slim scrollbar](#scrollbar-the-slim-scrollbar) | `e2e_tests/scrollbar.spec.ts` | 3 |

## Branch tags

A test that was added or changed on a feature branch has a badge with the branch name after its test name:

| Badge | Used for |
|---|---|
| ![fix/error-msg-removal](./badges/fix_error-msg-removal.svg) | Red: fixes (branches that start with `fix/`) |
| ![add/host-markdown-files](./badges/add_host-markdown-files.svg) ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) ![add/sort-page-cards](./badges/add_sort-page-cards.svg) ![add/search-page-cards](./badges/add_search-page-cards.svg) ![refactor/auth-checks](./badges/refactor_auth-checks.svg) ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg) | Green: all other changes |

A badge on a heading or at the top of a section means every test there was added on that branch. Tests without a badge are older than this convention.

To find every test of a change, search this file's Markdown source (not the rendered page) for the branch name. Each badge is an image in `docs/badges/`, with the branch name as its alternative text. A new branch needs its own image there.

## Before you run them

1. **Docker must be running.** The tests create and start their own database container. You don't need to do anything else for the database (see "The E2E database" below).
2. **`.env` must have** `BETTER_AUTH_SECRET`. The tests set their own `DATABASE_URL` and `BETTER_AUTH_URL` for the app they start.
3. **Chromium must be installed for Playwright.** Run this once per machine, since browsers aren't stored in the repo:
   ```bash
   npx playwright install chromium
   ```
4. **Ports 3100 and 5433 should be free.** The tests run their copy of the app on port 3100 and their database on port 5433. Your development app (port 3000) and database (port 5432) can keep running.

### The E2E database ![add/sort-page-cards](./badges/add_sort-page-cards.svg)

The tests have a Postgres of their own, in the Docker container `shareable-e2e-pg`, with the database `shareable_e2e` on port 5433. They never use the database in `.env` (`DATABASE_URL`, such as your `shareable-pg` container), so the users and pages you create for manual testing stay as they are between test runs.

Before every run, `e2e_tests/global-setup.ts` does this automatically:

1. Creates the container from the `postgres:16` image if it doesn't exist yet, or starts it if it's stopped. If it's already running, it's reused.
2. Waits until Postgres accepts connections.
3. Applies the current schema from `src/db/schema.ts` (`drizzle-kit push`), so you never need to run `npm run db:push` for the tests.
4. Empties every table, so each run starts with no users and no pages.

The container keeps its data in memory, since it's emptied on every run anyway. You can leave it running between runs, or stop or remove it any time (`docker stop shareable-e2e-pg` or `docker rm -f shareable-e2e-pg`). The next run creates or starts it again. To look inside after a run: `docker exec -it shareable-e2e-pg psql -U postgres -d shareable_e2e`.

The app the tests start gets `DATABASE_URL` (the E2E database) and `BETTER_AUTH_URL` (`http://localhost:3100`) from `playwright.config.ts`. These take priority over `.env`.

> **The tests empty only their own database.** All users, sessions, accounts and hosted pages in `shareable_e2e` are deleted before every run. Your development database isn't touched.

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
| Scrollbar | `npx playwright test e2e_tests/scrollbar.spec.ts` |

When a test fails, Playwright saves a screenshot, a trace and a page snapshot in `test-results/`. Open a trace with `npx playwright show-trace <path to trace.zip>` to replay the test step by step. `test-results/` and `playwright-report/` are ignored by git.

The unit tests are separate: `npm run test:run` runs Vitest and doesn't touch the database. See [unit_tests_plan.md](./unit_tests_plan.md).

## How the tests are set up

| File | Purpose |
|---|---|
| `playwright.config.ts` | Settings: tests live in `e2e_tests/`, run in Chromium at `http://localhost:3100`, in parallel. It starts the app with `npm run start -- --port 3100` (the production build), pointed at the E2E database, and stops it afterwards. If an E2E app from an earlier run is still on port 3100, the tests use it instead. Port 3100 rather than 3000 means a development app (`npm run dev`), which uses your own database, is never used by mistake. |
| `e2e_tests/e2e-database.ts` ![add/sort-page-cards](./badges/add_sort-page-cards.svg) | The E2E database's settings (container `shareable-e2e-pg`, port 5433, database `shareable_e2e`) and the steps that prepare it: create or start the container, wait for it, apply the schema and empty it. |
| `e2e_tests/global-setup.ts` | Runs once before all tests and prepares the E2E database (see "The E2E database" above). |
| `e2e_tests/fixtures.ts` | Gives each test its own made-up client IP address (see "Rate limiting" below). Every spec file imports `test` and `expect` from here, not from `@playwright/test`. |
| `e2e_tests/helpers.ts` | Shared steps: `newUser`, `signUp`, `signIn`, `hostPage` (uploads an HTML or Markdown file and returns its share link), `hostPages` (quickly uploads `page-1.html`, `page-2.html` and so on), `pageRow`, `unlock`, and `FORM_ERROR` (a locator for the app's error messages). |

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
| an open dashboard can't change anything once the session is gone ![refactor/auth-checks](./badges/refactor_auth-checks.svg) | With the dashboard open, the session cookie is deleted. Removing a page then goes to `/sign-in`, and after signing in again the page is still there. |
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
| lists pages newest first ![add/sort-page-cards](./badges/add_sort-page-cards.svg) | After uploading `first.html` then `second.html`, the list shows "2 hosted files" with `second.html` on top. Only the cards in the "Hosted pages" list are checked, since toast messages are list items too. |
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
| gives a share link on this site | "Share link" copies the app's own address plus `/p/<id>`, such as `http://localhost:3100/p/<id>`. |
| changes the keypass | "Set keypass" saves the new keypass, shows "Keypass updated.", updates the shown keypass and clears the field. |
| removes a page after confirmation | "Remove" asks "Remove this page?". Confirming shows "Page removed." and the list is empty. |
| keeps the page when removal is cancelled | "Cancel" closes the dialog and the page stays. |

### Scrolling ![add/fixed-upload-card](./badges/add_fixed-upload-card.svg)

The dashboard is always exactly one screen tall, and the window itself doesn't scroll. Only the list of page cards ("Hosted pages") scrolls. The header, the "Your pages" heading and the upload card stay where they are. On wide screens (1024 px and wider) the upload card is beside the list. On narrow screens, such as phones, it's above the list, and clicking its title "Upload a page" folds it away to leave more room for the list. When the dashboard opens on a narrow screen (or the window becomes narrow), the card starts folded only if, open, it would leave too little room for the page cards to fit without scrolling. Otherwise it starts open. Uploading pages never folds an open card. Most tests first upload `page-1.html` to `page-4.html` or `page-5.html`, more cards than fit on the screen.

**On a wide screen**

| Test | What it checks |
|---|---|
| scrolls only the page cards, while the upload card stays put | At 1280×720 the list can scroll and the window can't. Turning the mouse wheel over the list moves the cards up. The window stays at the top, and the upload card and the heading don't move. Scrolled to the end, the oldest card is on screen and the upload card is still fully visible in the same place. |
| scrolling over the upload card moves nothing | The mouse wheel over the upload card scrolls neither the window nor the list. |
| the upload form still works with the list scrolled down ![add/sort-page-cards](./badges/add_sort-page-cards.svg) | With the list scrolled to the end, uploading `latest.html` works. The list shows "6 hosted files" with `latest.html` first. Only the cards in the "Hosted pages" list are checked. |
| never starts with the upload card folded, even when the list needs scrolling | After reloading with 5 pages at 1280×720, the list scrolls, but the title is plain text, not a toggle, and the form is shown. |
| in a short window, the upload card scrolls on its own so it can still be used | At 1280×420 the upload card doesn't fit, so it scrolls inside its own column instead of being cut off. The window still doesn't scroll, and a page can be uploaded. |

**On a narrow screen**

| Test | What it checks |
|---|---|
| keeps the upload card at the top while the page cards scroll | At 390×844, after uploading 4 pages, the card is still open even though the list is now too long. The upload card is above the list. Only the list scrolls: turning the mouse wheel over it moves the cards, while the window and the upload card stay put. Scrolled to the end, the oldest card is on screen and the upload card is still fully visible in the same place. |
| folds the upload card by its title to give the list more room | The title "Upload a page" is a button that starts expanded. Clicking it hides the form but keeps the title on screen, and the list grows by more than 150 px. The window still doesn't scroll. Clicking it again shows the form and gives the list its old height back. |
| uploads work after folding and unfolding the card | A keypass typed before folding is still there after unfolding, and uploading `phone.html` with it works. |
| in a short window, the upload card takes at most 60% of the height | At 390×500 the upload card is limited to 60% of the window and scrolls on its own. The window doesn't scroll, and a page can still be uploaded. |
| starts with the upload card folded when the page cards wouldn't fit beside it | After reloading with 4 pages at 390×844, the card is folded, the newest page card is on screen and the window doesn't scroll. Clicking the title opens the card, and the list gets shorter. |
| starts with the upload card open when it and the page cards fit | After reloading with 1 page on a tall phone screen (430×932), the card is open and the list doesn't need scrolling. |
| starts with the upload card open when there are no pages | After reloading with no pages, the card is open. |
| a folded card opens again when the window becomes wide | After folding the card and widening the window to 1280×720, the whole form is shown again and the title is plain text, not a button. |

### Sorting ![add/sort-page-cards](./badges/add_sort-page-cards.svg)

With two or more pages, a "Sort pages" group appears next to "Your pages". It has a **Sort by** menu (Date added, File name) and an **Order** menu (Ascending, Descending). The order options name what they mean for the chosen sort: "Ascending (oldest first)" and "Descending (newest first)" for dates, "Ascending (A–Z)" and "Descending (Z–A)" for names. It starts with the newest page first, as before. The choice is remembered in the browser (localStorage), so it stays after a reload and after signing out and back in, while another browser starts with newest first. Several tests upload `banana.html`, then `apple.html`, then `cherry.md`, so the date order and the name order differ.

| Test | What it checks |
|---|---|
| shows the sort controls only once there are two pages | With no pages or one page there are no sort controls. With two, they show "Date added" and descending. |
| sorts the page cards by date added and by file name, both ways | Newest first gives cherry, apple, banana, and oldest first gives banana, apple, cherry. Switching to "File name" keeps the direction (ascending: apple, banana, cherry). Z–A gives cherry, banana, apple. Switching back to "Date added" keeps descending, now labelled "Descending (newest first)". |
| keeps the chosen order while pages are added and removed | With A–Z chosen, uploading `avocado.html` puts it second, not at the top, and removing a page keeps the order. |
| remembers the chosen order after a reload, without hydration errors | With A–Z chosen, after a reload "File name" and ascending are still selected and the cards are in name order. The server renders the default order and the browser applies the saved one after hydrating, so the test also checks that the browser console reports no hydration error. |
| remembers the chosen order after signing out and back in | With oldest first chosen, signing out and signing back in in the same browser keeps that order. |
| another browser starts with the newest page first | The same account, signed in from a separate browser with nothing saved, starts with "Date added" and descending. The first browser keeps its own choice after a reload. |
| sorting starts the list from the top | With 5 pages and the list scrolled to the end, changing the sort scrolls the list back to the top. |
| works on a narrow screen | At 390×844 the sort controls fit on screen and sort the cards, and the window still doesn't scroll. |

### Searching ![add/search-page-cards](./badges/add_search-page-cards.svg)

With at least one page, a "Search file names" field appears above the page cards. 500 ms after the last character typed, only the pages whose file name contains the text, or words that sound like it in English (`fone` finds `phone-list.html`), stay in the list, with a bubble around each matched part of the name. Upper and lower case, accents, and spaces around the text don't matter. If there are none, "No file names contain the text typed" is shown instead. Clearing the field brings every page back. The search isn't remembered after a reload.

| Test | What it checks |
|---|---|
| shows the search field once there is a page | With no pages there is no field. After the first upload it's there, and empty. |
| keeps only the pages whose file name contains the text, until it is cleared | `report` keeps `Team-Report.html` and `sales-report.html`, and `.md` keeps `notes.md`. Clearing the field lists all three. |
| also finds file names that sound like the text | `fone` finds `phone-list.html`, and `sails riport` finds `sales-report.html`. `bone` sounds different and shows the message. |
| puts a bubble around the matched part of each file name | `port` is marked in both report names. `riport` marks the whole word `report`. Clearing the field removes the bubbles. |
| shows a match at the end of a long file name on a narrow screen | At 390×844 a long name wraps instead of being cut off, so the bubble around `budget` at its end is fully visible. |
| shows a message when no file name contains the text | `budget` shows the message and no cards. Changing the text to `notes` removes the message and shows `notes.md`. |
| waits until 500 ms after the last character | With the browser's clock under the test's control, nothing is filtered 450 ms after the last character (850 ms after the first). 50 ms later the list is. |
| works together with sorting, uploading and removing | The results can be sorted. A new page that matches joins them in order, and removing it takes away only that page. Clearing the field keeps the chosen order. |
| starts with an empty search after a reload | After a reload the field is empty and every page is listed. |
| the search field stays put while the page cards scroll | With 5 pages at 1280×720, scrolling the list doesn't move the field. Searching scrolls the list back to the top. |
| works on a narrow screen | At 390×844 the field and the message fit on screen, and the window still doesn't scroll. |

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

### Too many wrong keypasses ![add/keypass-unlock-rate-limit](./badges/add_keypass-unlock-rate-limit.svg)

Each visitor may try 5 wrong keypasses a minute and 20 a day on a page, and everyone together 100 a day. In these tests each visitor has an IP address of their own. The limits that need a day to pass are covered by the unit tests.

| Test | What it checks |
|---|---|
| after 5 wrong keypasses, refuses the right one too, but only for that visitor | The 6th try shows "Too many wrong keypasses for this page. Try again in 1 minute." even with the right keypass, and sets no access cookie. Clearing cookies and reloading doesn't help. A visitor with another address can still unlock the page. |
| a page at its daily limit refuses everyone until the owner sets a new keypass | The test sets the page's count to 100 in the E2E database. A new visitor with the right keypass is told to try again in 24 hours. A visitor who had already unlocked the page still sees it. After the owner sets a new keypass, it works at once. |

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

## Scrollbar: the slim scrollbar

![add/fixed-upload-card](./badges/add_fixed-upload-card.svg) (every test in this section)

**File:** `e2e_tests/scrollbar.spec.ts`
**Page tested:** `/`, the dashboard. Every test starts by signing up a new user.

The dashboard's scroll areas use a 4 px scrollbar, much narrower than the browser's usual one (about 15 px). The tests also measure the usual width on a throwaway element, to check that the slim one really is narrower. Headless Chromium normally hides scrollbars, so this file turns that off (`--hide-scrollbars`). Playwright only allows that setting for a whole file, which is why these tests aren't in `dashboard.spec.ts`.

| Test | What it checks |
|---|---|
| the page list's scrollbar is 4px wide, narrower than usual, on a wide screen | With 5 pages at 1280×720, the list's scrollbar is 4 px wide, and the browser's usual scrollbar is wider. |
| the page list's scrollbar is 4px wide, narrower than usual, on a narrow screen | The same at 390×844. |
| the upload card's scrollbar is also 4px wide in a short window | At 1280×420 the upload card scrolls, and its scrollbar is also 4 px wide. |

---

## Things the E2E tests found

These are current app behaviours that the tests record. None of them are failures, but you may want to change them.

1. **Missing pages answer `200`, not `404`, on `/p/<id>`.** The "Page not found" screen is streamed inside a `Suspense` boundary after the response has started, so the status code can't change. The page is `noindex`, so this mostly matters for monitoring.
2. **Rate limiting depends on a proxy.** Without a proxy setting `X-Forwarded-For`, for example `next start` exposed directly, Better Auth puts all clients in one shared bucket. Then 3 failed sign-ins per 10 seconds from anyone block sign-in for everyone. On Vercel the proxy sets the header, so this doesn't apply. If you ever self-host, configure `advanced.ipAddress` in `src/lib/auth.ts`.
3. **`next build` can stop when an AI coding agent runs it.** If the installed Next.js version has a known security advisory, `next build` and `next dev` stop with a "SecurityFatalError" the first time a coding agent runs them. Running the same command again within 5 minutes continues with a warning. In a normal terminal you get a prompt you can skip instead. This is an upgrade reminder, not an app or test failure. It happened on Next.js 16.4.0 and stopped after the upgrade to 16.5.1, but it will return if an advisory is published for the installed version. The fix is to upgrade Next.js. `npm run test:e2e` builds as a separate step, so a stopped build is easy to see. The reminder is controlled by `experimental.agentUpgrade` in `next.config.ts`.
