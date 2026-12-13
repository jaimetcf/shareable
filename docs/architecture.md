# Architecture

Shareable is a Next.js 16 application. Signed-in users upload `.html` or Markdown (`.md`) files, and each file is shared through a link that asks for a keypass before the page is shown.

The whole app is one Next.js project: the UI, the server logic and the auth API all run in the same deployment. Data is stored in one PostgreSQL database. There is no separate backend service, no middleware/proxy file, and no external storage: uploaded files are stored in a database column.

## 1. High-level overview

```mermaid
flowchart TB
    Owner["Page owner<br/>(signed in)"]
    Visitor["Visitor<br/>(has share link + keypass)"]

    subgraph Browser
        subgraph UI["Client components (src/components)"]
            AuthScreen["AuthScreen<br/>sign-in / sign-up form"]
            Dashboard["Dashboard<br/>upload, list, sort, search,<br/>keypass, delete"]
            KeypassGate["KeypassGate<br/>unlock dialog"]
        end
        subgraph ClientLib["Browser-side libraries (src/lib)"]
            ListLib["sort-pages.ts, search-pages.ts,<br/>phonetic.ts<br/>order and filter the list"]
            SortPref["use-sort-preference.ts<br/>remembers the sort choice"]
        end
        Storage[("localStorage<br/>shareable.pageSort")]
        Hosted["Hosted HTML document<br/>(sandboxed, not app UI)"]
    end

    subgraph NextApp["Next.js 16 server (Vercel or local)"]
        direction TB

        subgraph Routes["App Router (src/app)"]
            HomePage["/ — page.tsx<br/>dashboard (auth required)"]
            SignPages["/sign-in, /sign-up"]
            LockedPage["/p/[id] — page.tsx<br/>locked page"]
            ViewRoute["/p/[id]/view — route.ts<br/>serves raw HTML<br/>or rendered Markdown"]
            AuthRoute["/api/auth/[...all] — route.ts<br/>better-auth handler"]
            Actions["Server Actions<br/>actions/pages.ts<br/>uploadPage, deletePage,<br/>updateKeypass, unlockPage"]
        end

        subgraph Lib["Server libraries (src/lib)"]
            Guard["auth-guard.ts<br/>requireUser(),<br/>requireSignedOut()"]
            Session["session.ts<br/>getCurrentUser()"]
            AuthLib["auth.ts<br/>getAuth() — better-auth"]
            Pages["pages.ts<br/>validation + page queries"]
            Markdown["markdown.ts<br/>renders .md as HTML"]
            Access["access.ts<br/>keypass compare,<br/>HMAC access tokens"]
            Limit["unlock-limit.ts<br/>limits wrong keypasses"]
        end

        subgraph Data["Data layer (src/db)"]
            Db["index.ts — getDb()<br/>Drizzle ORM"]
            Schema["schema.ts<br/>tables + relations"]
        end
    end

    PG[("PostgreSQL<br/>Neon (prod) or<br/>Docker postgres:16 (local)")]

    Owner --> AuthScreen
    Owner --> Dashboard
    Visitor --> KeypassGate
    Visitor --> Hosted

    SignPages -. "server-renders" .-> AuthScreen
    HomePage -. "server-renders" .-> Dashboard
    LockedPage -. "server-renders" .-> KeypassGate
    ViewRoute -. "returns HTML" .-> Hosted

    AuthScreen -- "authClient (fetch)" --> AuthRoute
    Dashboard -- "authClient.signOut" --> AuthRoute
    Dashboard -- "server action calls" --> Actions
    KeypassGate -- "unlockPage action" --> Actions
    Dashboard --> ListLib
    Dashboard --> SortPref
    SortPref --> Storage

    HomePage -- "requireUser" --> Guard
    SignPages -- "requireSignedOut" --> Guard
    HomePage --> Pages
    LockedPage --> Pages
    LockedPage --> Access
    ViewRoute --> Pages
    ViewRoute --> Access
    ViewRoute --> Markdown
    Actions -- "requireUser" --> Guard
    Actions --> Pages
    Actions --> Access
    Actions --> Limit
    Limit --> Db
    Actions --> Db

    Guard --> Session
    Session --> AuthLib
    AuthRoute --> AuthLib
    AuthLib -- "drizzle adapter" --> Db
    Pages --> Db
    Db --> Schema
    Db --> PG
```

### How to read the diagram

- **Solid arrows** are interactions and calls. People only interact with what runs in their browser: the client components, or the hosted HTML document.
- **Dotted arrows** show what each server route sends to the browser. When the browser opens a URL (for example `/sign-in`, or a share link), the matching route runs on the server and renders the client component for that screen.
- **`/p/[id]/view` is the exception.** It has no client component. The route returns the uploaded HTML, or the uploaded Markdown rendered as HTML, as a standalone, sandboxed document, so the visitor interacts with that document directly, not with Shareable's UI.

### Layers

| Layer | Files | Role |
|---|---|---|
| **Routes (Server Components)** | `src/app/page.tsx`, `sign-in/page.tsx`, `sign-up/page.tsx`, `p/[id]/page.tsx`, `layout.tsx`, `not-found.tsx` | Render on the server. They check who is signed in (through `auth-guard.ts`) or read the page record, redirect when needed, and pass data to client components. Dynamic content is wrapped in `<Suspense>` with skeleton fallbacks (needed because `cacheComponents` is enabled). |
| **Route Handlers** | `src/app/api/auth/[...all]/route.ts`, `src/app/p/[id]/view/route.ts` | Plain HTTP endpoints. One forwards every auth request to better-auth. The other returns a stored page (HTML as-is, Markdown rendered) as a raw response once the access cookie checks out. |
| **Server Actions** | `src/app/actions/pages.ts` | All writes go through these: upload, delete, change keypass, unlock. All but unlock, which is for visitors without an account, start with `requireUser()`. They are called from client components like normal async functions. |
| **Client Components** | `src/components/*.tsx` | Interactive UI: forms, toasts, clipboard and dialogs, plus sorting and searching the list of pages (see [section 4.4](#44-browsing-the-dashboard-layout-sorting-and-search)). `src/components/ui/*` contains shadcn/Radix primitives styled with Tailwind v4. |
| **Server libraries** | `src/lib/access.ts`, `auth.ts`, `auth-guard.ts`, `markdown.ts`, `pages.ts`, `session.ts`, `unlock-limit.ts` | Business logic. All except `auth.ts` import `"server-only"`, so they can never be bundled for the browser. |
| **Browser-side libraries** | `src/lib/sort-pages.ts`, `search-pages.ts`, `phonetic.ts`, `use-sort-preference.ts`, `use-media-query.ts`, `auth-client.ts` | Code the client components use. The first three are plain functions that order and filter the list of pages. The two `use-*` files are React hooks. `auth-client.ts` calls the auth API. |
| **Shared libraries** | `src/lib/page-types.ts`, `user.ts`, `utils.ts` | Types and small helpers that are safe on both sides. For example, the upload form and the Server Action use the same check for which files can be hosted. |
| **Data layer** | `src/db/index.ts`, `src/db/schema.ts`, `drizzle.config.ts` | Drizzle ORM schema and a lazily created database client. |

## 2. Routes

| Path | Type | Access | Behaviour |
|---|---|---|---|
| `/` | Page | Signed-in users | Redirects to `/sign-in` when there is no session. Otherwise lists the user's pages in the `Dashboard`, which sorts and searches them in the browser. |
| `/sign-in`, `/sign-up` | Page | Visitors who aren't signed in | Redirect to `/` when already signed in. Otherwise render `AuthScreen`. |
| `/p/[id]` | Page | Public | Shows the "Page not found" screen (`not-found.tsx`) when the ID isn't a UUID or the page doesn't exist. The HTTP status is still `200`, because the response has already started streaming when the page is looked up. Redirects to `/view` when the access cookie is already valid. Otherwise shows `KeypassGate`. |
| `/p/[id]/view` | Route Handler (`GET`) | Valid access cookie | Returns the stored HTML, or rendered Markdown for `.md` files, with strict security headers. Without a valid cookie it redirects back to `/p/[id]`. Returns 404 with its own "Page not found" page (`not-found-response.ts`) when the ID isn't a UUID or the page doesn't exist, because Route Handlers can't render `not-found.tsx`. |
| `/api/auth/*` | Route Handler | Public | better-auth endpoints: sign-up, sign-in, sign-out and session. |

## 3. Data model

```mermaid
erDiagram
    user ||--o{ session : has
    user ||--o{ account : "signs in via (1 row per method; credential only today)"
    user ||--o{ page : owns
    page ||--o{ unlock_limit : "counts unlock tries in"

    user {
        text id PK
        text name
        text email UK
        boolean email_verified
        text image
        timestamptz created_at
        timestamptz updated_at
    }
    session {
        text id PK
        text token UK
        timestamptz expires_at
        text ip_address
        text user_agent
        text user_id FK
    }
    account {
        text id PK
        text account_id
        text provider_id
        text password "hashed by better-auth"
        text user_id FK
    }
    verification {
        text id PK
        text identifier
        text value
        timestamptz expires_at
    }
    page {
        text id PK "random UUID"
        text user_id FK
        text file_name
        text html "full uploaded file (HTML or Markdown source)"
        text keypass "plain text"
        timestamptz created_at
        timestamptz updated_at
    }
    unlock_limit {
        text page_id PK, FK
        text scope PK "page, or one visitor's minute or day"
        integer tries
        timestamptz resets_at
    }
```

- `user`, `session`, `account` and `verification` are the tables better-auth needs (`authSchema`). `page` (`hostedPage` in code) and `unlock_limit` (`unlockLimit`) are the app's own tables.
- Every foreign key to `user` uses `ON DELETE CASCADE`. Deleting a user removes their sessions, accounts and pages. `unlock_limit` does the same for `page`: its rows go when the page is deleted.
- See [User and account: one-to-many in the schema, one-to-one in practice](#user-and-account-one-to-many-in-the-schema-one-to-one-in-practice) for why `user` → `account` is drawn as one-to-many.
- The schema is applied with `npm run db:push` (`drizzle-kit push`). The repo has no migration files, so run it again after every schema change. In production, run it **before** deploying code that needs the change: without the `unlock_limit` table, for example, unlocking a page or changing a keypass fails with an error.

### User and account: one-to-many in the schema, one-to-one in practice

The diagram shows `user` → `account` as one-to-many because that is what the schema allows. In practice, as the app is configured today, every user has exactly one account. This is a deliberate design decision.

**What the schema says.** In `src/db/schema.ts`, `account.user_id` is a plain foreign key to `user.id`. It has an index (`account_user_id_idx`) but no unique constraint, and `userRelations` declares `accounts: many(account)`. Nothing in the database stops a user from having several account rows.

**Why it's designed that way.** In better-auth, `user` is the person and `account` is one way of signing in as that person. A user who signs in with email/password and also with Google and GitHub gets three `account` rows (`provider_id` = `credential`, `google`, `github`), all pointing to the same user. The schema comes from better-auth, so it leaves room for that.

**What happens in this app.** `src/lib/auth.ts` turns on only `emailAndPassword` and adds no social providers. Sign-up creates the `user` and a single `credential` account (which holds the hashed password) together. There's no flow that adds another account, so in practice every user has exactly one.

**Implications:**
- The one-account rule isn't enforced in the database. It holds only because of how better-auth is set up.
- Adding a social provider later needs **no schema change**. Users who link a provider start getting several `account` rows, which the schema already supports.
- Code that reads accounts shouldn't assume there's exactly one row per user. To find the password account, filter by `provider_id = 'credential'`.

### User and session: one user can be signed in on several devices at once

> ⚠️ **Pending analysis.** This behaviour may cause concurrency issues in the future and needs to be analysed further. No changes have been made for now. This section records how sessions work today so the topic isn't forgotten.

Unlike `user` → `account`, the one-to-many between `user` and `session` is what really happens in this app, not just what the schema allows. One user can be signed in on a laptop, a phone and a second browser at the same time, and each of those is its own `session` row.

**What the schema says.** In `src/db/schema.ts`, `session.user_id` is a plain foreign key to `user.id`. It has an index (`session_user_id_idx`) but no unique constraint. Each row has its own unique `token` and its own `expires_at`, `ip_address` and `user_agent`, so a row describes one signed-in device or browser.

**How it works at runtime.**
- **Every successful sign-in (and the automatic sign-in after sign-up) creates a new session row.** better-auth stores that row's token in a cookie in that browser.
- **Earlier sessions stay valid.** `src/lib/auth.ts` doesn't change better-auth's session settings or add anything that limits how many sessions a user has, so better-auth's defaults apply. As understood at the time of writing, those defaults are: signing in again doesn't end the user's other sessions, a session lasts 7 days, and its expiry is pushed forward about once a day while it's being used. These values aren't set anywhere in this repo, so check the better-auth docs for the installed version before relying on them.
- **`getCurrentUser()` only checks the current browser's session.** It calls `auth.api.getSession(...)`, which looks up the session from the cookie that browser sent. It never looks at the user's other sessions.
- **Signing out ends only the current session.** The Dashboard's "Sign out" button calls `authClient.signOut()`, which deletes that browser's session row. The user's other devices stay signed in.

**What the app doesn't have:**
- **A screen for seeing or ending sessions on other devices.** better-auth has server functions for listing and revoking a user's sessions, but this app doesn't use them. A user who loses a device can't sign it out from the app. Until that session expires, the only options are deleting the rows from the database or changing `BETTER_AUTH_SECRET`, which signs out every user.
- **A limit on how many devices can be signed in at once.**

**Not to confuse with page unlock cookies.** The `shareable_pass` cookie that unlocks a shared page isn't a session and isn't stored in the database. It belongs to the visitor's browser, isn't linked to any user, and is checked by its signature alone (see [section 5](#5-page-access-token-design-srclibaccessts)). Signing out doesn't affect it.

**Points to cover in the analysis** (observed in the code, not yet assessed):
- **Edits from several devices aren't coordinated.** `updateKeypass` and `deletePage` write without checking whether the page changed since the screen was loaded, so the last write wins. For example, two devices that set different keypasses at almost the same time end with whichever request arrived last.
- **Other devices can show out-of-date data.** A dashboard open on one device doesn't update when the same user uploads, deletes or changes a keypass on another device. It catches up only when that dashboard's page is refreshed (the actions call `router.refresh()` only on the device that made the change).
- **There's no way to end every session at once.** Signing out or revoking access affects one device at a time, and the app offers neither across all of them.
- **Session lifetime isn't configured explicitly.** It relies on better-auth's defaults.

### Verification: short-lived, single-use values (unused today)

The `verification` table is where better-auth keeps short-lived, single-use values, such as an email-confirmation link or a password-reset link. In this app it's probably never written to, because none of the features that use it are turned on.

**What it holds.**

| Column | Meaning |
|---|---|
| `identifier` | What the value is for, and for whom. For example, a password-reset token or an email address waiting to be confirmed. |
| `value` | The secret or the data being checked, such as a token, code or user ID. |
| `expires_at` | When the value stops being valid. Verification values are meant to last minutes or hours, not days. |

Its rows are created when a flow starts, checked once when the user comes back (by clicking the link or entering the code), and then deleted or left to expire.

**Why it has no link to `user` in the diagram.** It has no foreign key to `user` because a value sometimes has to exist before there is a user, or is keyed by an email address rather than a user ID. That's why the ER diagram draws it on its own.

**What better-auth uses it for.** Depending on which features are turned on:
- **Email verification:** the token in the "confirm your email" link, which sets `user.email_verified` to true.
- **Password reset:** the token in the "reset your password" link.
- **Magic links and one-time codes** (plugins): sign-in links or codes sent by email or SMS.
- **Social sign-in:** temporary data kept between leaving for the provider (Google, GitHub and so on) and coming back.

**What happens in this app.** In `src/lib/auth.ts`, none of those features are set up:
- `emailAndPassword` has no function for sending verification or reset emails, and email verification isn't required, so no email flow runs.
- There are no social providers.
- The only plugin is `nextCookies()`, which just handles cookies.

So the table is created by `db:push` (better-auth needs it in its schema), but as far as the code shows it stays empty. Some internal better-auth flows may also use this table in ways that aren't visible from this repo, so treat "always empty" as what the code shows, not a guarantee.

**Consequences** (also listed in [section 8](#8-notable-design-decisions-and-trade-offs)):
- **`user.email_verified` is always `false`.** Anyone can sign up with any email address without proving they own it.
- **There's no "forgot password" option.** A user who forgets their password can't recover the account from the app.

### Database connection

`getDb()` in `src/db/index.ts` reads `DATABASE_URL` (or `POSTGRES_URL`) the first time it is called and picks a driver:

- If the host ends in `neon.tech`, it uses `drizzle-orm/neon-http` with `@neondatabase/serverless` (HTTP, suited to serverless functions on Vercel).
- For any other host, it uses `drizzle-orm/node-postgres` with a `pg` connection pool (local Docker Postgres).

The client is created once and reused for the life of the process. `getAuth()` in `src/lib/auth.ts` follows the same lazy-singleton pattern for the better-auth instance.

## 4. Key flows

### 4.1 Sign up / sign in

```mermaid
sequenceDiagram
    actor U as User
    participant AS as AuthScreen (client)
    participant API as /api/auth/[...all]
    participant BA as better-auth
    participant DB as PostgreSQL

    U->>AS: Submit email + password
    AS->>API: authClient.signUp.email / signIn.email
    API->>BA: toNextJsHandler(getAuth())
    BA->>DB: Create or check user, account, session
    BA-->>AS: Set-Cookie (session cookie)
    AS->>AS: router.push("/") + router.refresh()
    Note over AS: Server Components now call<br/>requireUser() → getCurrentUser()<br/>→ auth.api.getSession(headers)
```

- Email and password only, with an 8-character minimum password. `autoSignIn` signs users in right after sign-up.
- `trustedOrigins` allows `BETTER_AUTH_URL` (or `https://$VERCEL_URL`), `http://localhost:3000`, and any localhost origin outside production.

#### Auth checks (`src/lib/auth-guard.ts`)

The rules for who may continue, and where everyone else is sent, are in one module. Each Server Component and Server Action that depends on who is signed in calls it first:

| Function | Used by | What it does |
|---|---|---|
| `requireUser()` | `/`, `uploadPage`, `deletePage`, `updateKeypass` | Returns the signed-in user, or redirects to `/sign-in`. |
| `requireSignedOut()` | `/sign-in`, `/sign-up` | Redirects to `/` when already signed in. |

- Both call `getCurrentUser()` (`session.ts`), which only reads the session and decides nothing.
- **New pages and actions for signed-in users must call `requireUser()` themselves.** Nothing runs it for them. `requireUser()` returns the user, whose ID the queries need.
- `/p/[id]`, `/p/[id]/view` and `unlockPage` don't use it. They are for visitors without an account, and check the keypass or the access cookie instead (see [section 4.3](#43-opening-a-shared-page-keypass-gate)).

### 4.2 Uploading a page

```mermaid
sequenceDiagram
    actor O as Owner
    participant D as Dashboard / UploadCard (client)
    participant A as uploadPage (Server Action)
    participant L as lib/pages.ts
    participant DB as PostgreSQL

    O->>D: Choose .html or .md file + keypass
    D->>D: file.text() in the browser<br/>(checks .html/.htm/.md extension)
    D->>A: FormData { fileName, html, keypass }
    A->>A: requireUser() (redirects to /sign-in if no session)
    A->>L: normalizeFileName, isHostableFileName,<br/>validateHtml (≤ 1.5M chars, no NUL),<br/>validateKeypass (4–200 chars)
    A->>DB: INSERT page (id = crypto.randomUUID())
    A->>A: revalidatePath("/")
    A-->>D: { ok: true }
    D->>D: toast + router.refresh()
```

- The browser reads the file and sends its text. The server never receives a file upload. The Server Action body limit is raised to 2 MB in `next.config.ts` to fit the 1.5 MB file limit.
- `deletePage` and `updateKeypass` follow the same pattern. `requireUser()` → `isPageId()` → `getOwnedPage(user.id, pageId)` → a write scoped by **both** `id` and `user_id`, so users can only change their own pages.

### 4.3 Opening a shared page (keypass gate)

```mermaid
sequenceDiagram
    actor V as Visitor
    participant LP as /p/[id] (Server Component)
    participant KG as KeypassGate (client)
    participant UA as unlockPage (Server Action)
    participant UL as lib/unlock-limit.ts
    participant AC as lib/access.ts
    participant VR as /p/[id]/view (Route Handler)
    participant DB as PostgreSQL

    V->>LP: GET /p/{id}
    LP->>DB: getPageForAccess(id)
    LP->>AC: verifyPageAccess(cookie)
    alt cookie valid
        LP-->>V: redirect /p/{id}/view
    else no or invalid cookie
        LP-->>V: render KeypassGate
    end

    V->>KG: Enter keypass
    KG->>UA: FormData { pageId, keypass }
    UA->>DB: getPageForAccess(pageId)
    UA->>UL: takeUnlockTry(id, visitor)
    UL->>DB: Count the try in unlock_limit
    alt too many wrong keypasses
        UA-->>KG: { error: "Too many wrong keypasses…" }
    else try accepted
        UA->>AC: keypassMatches(stored, provided)
        alt wrong keypass
            UA->>UA: wait 400 ms
            UA-->>KG: { error }
        else match
            UA->>UL: forgiveUnlockTries(id, visitor)
            UA->>AC: signPageAccess(id, keypass)
            UA-->>V: Set-Cookie shareable_pass<br/>(httpOnly, path=/p/{id}, 12 h)<br/>+ redirect /p/{id}/view
        end
    end

    V->>VR: GET /p/{id}/view (with cookie)
    VR->>DB: getPageForAccess(id)
    VR->>AC: verifyPageAccess(id, cookie, keypass)
    VR-->>V: Stored HTML (or rendered Markdown) + sandbox CSP and no-store headers
```

#### Limits on wrong keypasses (`src/lib/unlock-limit.ts`)

`unlockPage` is the only place where a keypass can be tried. These limits keep it from being guessed by trying many:

| Limit, for one page | Wrong keypasses | Counted for |
|---|---|---|
| Rate limit | 5 | One visitor, 1 minute |
| Maximum per visitor | 20 | One visitor, 24 hours |
| Maximum per page | 100 | Everyone together, 24 hours |

- **The time starts at the first try.** When it's over, the count starts again. Refused tries aren't counted, so they don't extend the wait.
- **The try is counted before the keypass is compared.** A refused visitor gets the same answer for a right and a wrong keypass. Each count is raised by one conditional SQL statement, so sending many tries at once doesn't get more of them through.
- **A right keypass doesn't count.** It clears the visitor's own counts and gives the page back that one try.
- **Setting a new keypass clears every count of the page.** This is how an owner reopens a page that reached its daily limit. Visitors who already unlocked the page aren't affected by the limits, because the access cookie is checked without them (but a new keypass ends their access, as always).
- **The counts are in PostgreSQL**, because on Vercel the app runs as several short-lived instances that don't share memory. Old rows are deleted when a page gets its first try in a while.
- **A visitor is an IP address**, or a /64 network for IPv6. It's the last address in `X-Forwarded-For`, the one added by the proxy in front of the app, and it's stored only as a hash keyed with `BETTER_AUTH_SECRET`. People behind one shared address count as one visitor. Without a proxy, visitors can make up their address, and only the limit per page holds. Behind several proxies, all visitors may count as one.

### 4.4 Browsing the dashboard: layout, sorting and search

```mermaid
flowchart LR
    DB[("PostgreSQL")] -- "listPages(user.id)<br/>all pages, newest first" --> Home["/ (Server Component)"]
    Home -- "pages prop" --> Search["searchPages()<br/>keep the matching names"]
    Field["Search field"] -- "500 ms after the last change" --> Search
    Search --> Sort["sortPages()<br/>put in the chosen order"]
    Pref[("localStorage")] -- "useSortPreference()" --> Sort
    Sort --> Cards["Page cards"]
    Field -. "findMatches()<br/>bubbles around matches" .-> Cards
```

The server sends all of the user's pages at once, without their content: `listPages` selects the ID, file name, keypass and creation time, but not the `html` column. Everything below then happens in the browser, with no request to the server.

**Sorting** (`sort-pages.ts`, `use-sort-preference.ts`)
- With two or more pages, the user can sort by date added or by file name, in either direction. The default is newest first.
- Dates are compared with `createdAt`, an exact ISO 8601 timestamp, because the label shown on the card is only accurate to the minute. File names ignore case and accents, and numbers sort by value (`page-2` before `page-10`).
- The choice is saved in `localStorage` under `shareable.pageSort`, not in the database. It survives reloads and signing out, and is shared by the app's tabs, but it belongs to the browser, not the account. The server can't see it, so it renders the default order and the browser switches to the saved one right after hydrating.

**Search** (`search-pages.ts`, `phonetic.ts`)
- With at least one page, the user can search the file names. The search runs 500 ms after the last change to the field, and isn't remembered after a reload.
- A file name matches when it contains the text (ignoring case and accents), or has words that sound like it. `soundKey()` turns a word into a key using English spelling rules, and words with the same key count as sounding alike: `fone` finds `phone-list.html`. Numbers, very short words and abbreviations without vowels are never compared by sound.
- `findMatches()` also returns where each match is, so the card can put a bubble around it. When nothing matches, "No file names contain the text typed" replaces the list.

**Layout**
- The dashboard is exactly one screen tall and the window doesn't scroll. Only the list of page cards does, so the header, the upload card, and the sort and search controls stay in place.
- Below 1024 px the upload card sits above the list instead of beside it, and its title folds it away. `useMediaQuery` tells the dashboard which layout applies. The card starts folded if the page cards wouldn't fit below it without scrolling.

## 5. Page access token design (`src/lib/access.ts`)

The cookie `shareable_pass` holds a token made of three dot-separated parts:

```
<expiry ms> . <base64url(SHA-256(keypass))> . <base64url(HMAC-SHA256(secret, "<pageId>.<expiry>.<digest>"))>
```

- **Signed with `BETTER_AUTH_SECRET`:** it can't be forged or moved to another page, because the page ID is part of the signed data.
- **Expires after 12 hours:** checked against the expiry inside the token, and the cookie's `maxAge` is also 12 hours.
- **Tied to the current keypass:** the token carries a hash of the keypass. When the owner changes the keypass, every existing token stops working.
- **Scoped to one page:** the cookie `path` is `/p/{id}`, so the browser only sends it for that page.
- **Constant-time comparisons:** keypasses, signatures and digests are all compared with `timingSafeEqual`. Keypasses are hashed first so both sides are the same length.

## 6. Serving untrusted HTML

`/p/[id]/view` returns uploaded HTML exactly as it was stored. These headers keep it contained:

| Header | Purpose |
|---|---|
| `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups …` | Runs the document in a sandbox **without** `allow-same-origin`. The page gets an opaque origin, so its scripts can't act as the Shareable app. |
| `Cache-Control: private, no-store` | Keeps protected content out of shared caches and the browser cache. |
| `X-Content-Type-Options: nosniff` | Stops the browser from guessing a different content type. |
| `Referrer-Policy: no-referrer` | Keeps the share URL out of `Referer` headers on outbound links. |
| `X-Robots-Tag: noindex` | Keeps search engines from indexing the content. The `/p/[id]` page also sets `robots: noindex, nofollow` metadata. |

### Markdown files

- **The file name decides the type.** A page whose `file_name` ends in `.md` is Markdown. There is no separate type column.
- **The source is stored and rendered on every view.** The `html` column holds the Markdown exactly as uploaded. `src/lib/markdown.ts` converts it with `markdown-it` and wraps it in a styled document that follows the visitor's light or dark setting.
- **Scripts are blocked.** Markdown can contain inline HTML, which isn't sanitized. Instead, Markdown pages get a stricter policy, `sandbox allow-popups allow-popups-to-escape-sandbox allow-downloads`. Without `allow-scripts`, the browser runs no scripts or inline event handlers. The other headers are the same as for HTML.
- **Why `markdown-it`:** it limits nesting depth. In a test with hostile 1.5 MB files, `marked` overflowed the stack or blocked the server for several seconds. `markdown-it` took about 2 seconds at worst.

## 7. Configuration and deployment

| Setting | Where | Purpose |
|---|---|---|
| `DATABASE_URL` / `POSTGRES_URL` | env | Postgres connection. Also chooses the Neon or `pg` driver. |
| `BETTER_AUTH_SECRET` | env | Signs better-auth sessions **and** page access tokens. Also the key for hashing visitor addresses in `unlock_limit`. |
| `BETTER_AUTH_URL` | env | Public base URL. Falls back to `https://$VERCEL_URL`, then `http://localhost:3000`. |
| `cacheComponents`, `partialPrefetching` | `next.config.ts` | Next.js 16 rendering model. Static shells are prerendered and dynamic parts stream in through `<Suspense>`. |
| `serverActions.bodySizeLimit: "2mb"` | `next.config.ts` | Allows uploads up to the 1.5 MB limit. |
| Turbopack CSS rule | `next.config.ts` | Processes Tailwind v4 through `@tailwindcss/turbopack`. |

- **Local:** Docker `postgres:16`, then `npm run db:push`, then `npm run dev`.
- **Production:** Vercel, with Neon Postgres added through the Vercel integration.
- **Tests:** unit tests (Vitest) use PGlite, an in-memory Postgres, and need no setup. End-to-end tests (Playwright) run the production build on port 3100 against their own Docker database, `shareable-e2e-pg` on port 5433, so they never touch the development database. See [unit_tests_plan.md](./unit_tests_plan.md) and [e2e_tests.md](./e2e_tests.md).

## 8. Notable design decisions and trade-offs

- **Keypasses are stored in plain text.** This was a product choice, made so the dashboard can show and copy a page's keypass again at any time. Nothing else in the code requires it. The cost is that anyone with database access can read every keypass, and the dashboard sends all of a user's keypasses to the browser on each load. Hashing is possible if the keypass is shown only when it's set. A related issue: the unlock cookie contains an unsalted SHA-256 of the keypass, which can be guessed offline if a cookie leaks. See [keypass_tradeoffs.md](./keypass_tradeoffs.md).
- **Uploaded files live in Postgres.** This keeps the setup simple (no object storage), at the cost of row size. The 1.5 MB limit keeps that manageable.
- **The dashboard sorts and searches in the browser.** Results show without a server request and no extra queries are needed. The cost is that every page is loaded on each visit, because there's no pagination. That suits tens or hundreds of pages per user. With many more, sorting and search would have to move to the database. See [section 4.4](#44-browsing-the-dashboard-layout-sorting-and-search).
- **The sound search uses the app's own English rules.** `phonetic.ts` is a short list of spelling rules, not a library, so there's no dependency to maintain. It treats all vowels as the same, so it sometimes finds words that sound different (`time` finds `team.html`), and it doesn't cover sounds specific to other languages.
- **Wrong keypasses are limited per visitor and per page.** The limit per page is what stops guessing from many addresses: at 100 a day, trying all 10,000 four-digit keypasses takes 100 days, and all 1.7 million of four lowercase letters and digits takes about 46 years. The cost is that someone with the share link and several addresses can use up those 100 tries on purpose and keep new visitors out for up to a day, until the owner sets a new keypass. The dashboard doesn't show the owner that this happened. A four-digit keypass can still be guessed by a patient attacker, so longer ones are better. See [section 4.3](#limits-on-wrong-keypasses-srclibunlock-limitts).
- **The schema allows many accounts per user, but there's only one today.** The better-auth schema is kept as-is, so social sign-in providers can be added later without a migration. Only the email/password (`credential`) provider is turned on, so each user has one account. See [section 3](#user-and-account-one-to-many-in-the-schema-one-to-one-in-practice).
- **Email addresses aren't verified.** No verification email is sent and verification isn't required, so `user.email_verified` is always `false`. Anyone can sign up with an email address they don't own. See [section 3](#verification-short-lived-single-use-values-unused-today).
- **There's no password reset.** No reset email is set up, so a user who forgets their password can't recover the account from the app. Turning on either feature requires an email-sending service and a `sendVerificationEmail` / `sendResetPassword` function in `src/lib/auth.ts`. Both would store their tokens in the `verification` table, which already exists.
- **One secret for several jobs.** Rotating `BETTER_AUTH_SECRET` signs everyone out **and** invalidates every page access cookie. It also restarts the per-visitor unlock counts, but not the ones per page.
- **Auth checks are in one module that each route calls.** The rules are in `src/lib/auth-guard.ts`, and each Server Component and Server Action calls them where needed. There is deliberately no Next.js `proxy` (formerly `middleware`) file. It runs before routes rather than being called by them, it shouldn't query the database, and a change to its path matcher can silently stop covering a Server Action. Next.js recommends checking inside each action anyway. The cost is that a new page or action has to remember to call the check. See [section 4.1](#auth-checks-srclibauth-guardts).
- **Ownership is checked twice on writes.** It is checked with `getOwnedPage` and again in the `WHERE` clause of the update or delete.
