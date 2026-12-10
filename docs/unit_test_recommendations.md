# Unit Test Recommendations

Vitest is the best fit for unit testing this project. Use React Testing Library for the components and PGlite (Postgres running in memory) for the database queries. Leave async Server Components to end-to-end tests with Playwright.

> **Note:** `AGENTS.md` asks that the Next.js docs in `node_modules/next/dist/docs/` be checked first, because this Next.js version differs from older ones. `node_modules` wasn't installed when these recommendations were written, so those docs weren't read. After `npm install`, check that version's testing guides (`vitest.md`, `playwright.md`).

## The tech stack

| Layer | What the code uses |
|---|---|
| Framework | Next.js 16.4 (App Router, `cacheComponents`, Server Actions, Route Handlers), React 19.3 |
| Language | TypeScript (strict), ESM, `moduleResolution: "bundler"`, `@/*` path alias |
| Data | Drizzle ORM on Postgres, through either `pg` or the Neon serverless driver (`src/db/index.ts`) |
| Auth | better-auth with the Drizzle adapter and `nextCookies()` |
| UI | Radix / shadcn components, Tailwind v4, `next-themes`, `sonner` |
| Server-only code | `node:crypto` HMAC tokens (`src/lib/access.ts`), `import "server-only"` guards |
| Tests | None yet: no test runner, no test files, no `test` script |

## Recommended tools

**1. Vitest as the test runner.**
- It handles native ESM, TypeScript and `moduleResolution: bundler` without a Babel or SWC setup. Jest would need that setup here.
- It has the helpers this code needs:
  - `vi.mock` for `next/headers`, `next/navigation`, `@/db` and `@/lib/session`.
  - `vi.useFakeTimers()` / `vi.setSystemTime()` for the 12-hour token expiry, and for the 400 ms delay on a wrong keypass in `unlockPage`.
  - `vi.stubEnv("BETTER_AUTH_SECRET", …)` for the secret.
- Add `@vitejs/plugin-react` and `vite-tsconfig-paths` so the `@/` imports resolve.

**2. React Testing Library for the client components.**
- Packages: `@testing-library/react`, `@testing-library/user-event` and `@testing-library/jest-dom`, with `jsdom` (or `happy-dom`) as the test environment.
- This covers `keypass-gate.tsx`, `auth-screen.tsx` and `dashboard.tsx`. These use `useActionState`, the clipboard and `authClient`, so mock `@/lib/auth-client` and `navigator.clipboard`.

**3. PGlite (`@electric-sql/pglite`) with `drizzle-orm/pglite` for database-backed tests.**
- It runs real Postgres in memory, so the queries in `src/lib/pages.ts` (`listPages`, `getOwnedPage`, `getPageForAccess`) and the ownership checks in the server actions run as real SQL. You don't need Docker.
- Load the schema with `drizzle-kit`'s `pushSchema` or with generated migrations.
- If you'd rather test against the same Docker `postgres:16` the README uses, Testcontainers (`@testcontainers/postgresql`) is the heavier alternative.

**4. Playwright for what unit tests can't cover.**
- Next.js's own guidance has been that Vitest doesn't support async Server Components, which would cover `src/app/p/[id]/page.tsx` and `src/app/page.tsx`. Confirm that in the 16.4 docs.
- Playwright also covers the full sign-up → upload → unlock → view flow, including the cookie path and the `Content-Security-Policy` sandbox.

## Setup details specific to this codebase

These are recommendations for configuring and writing the unit tests. None of them change the application code. Some are one-time configuration (in `vitest.config.ts` or a shared setup file). Others are techniques to use inside the tests themselves. Without them, tests would crash on import (`server-only`), behave unpredictably (the cached `getDb()`), or be awkward to assert on (`redirect()` throws instead of returning).

- **`server-only` throws outside the React Server environment.** Alias it to an empty module in `vitest.config.ts` (`resolve.alias: { "server-only": "<empty stub>" }`), or `vi.mock("server-only", () => ({}))` in a setup file.
- **`redirect()` and `notFound()` work by throwing.** Mock them to throw identifiable errors so tests can assert `rejects.toThrow(...)` on `requireUser` and `unlockPage`.
- **`getDb()` and `getAuth()` cache their instances at module level.** Mock `@/db` to return your PGlite Drizzle instance, or call `vi.resetModules()` between tests.
- **Route Handlers are plain functions.** You can test `GET` in `src/app/p/[id]/view/route.ts` directly with `new Request(...)` and `{ params: Promise.resolve({ id }) }`, then check the status, redirect and security headers.
- **Use two environments.** Run `src/lib/**` and `src/app/**` tests in `node` (they need `node:crypto` and `Buffer`) and `src/components/**` tests in `jsdom`, using Vitest projects or a per-file `// @vitest-environment jsdom` comment.

## What to test first (best value for effort)

1. **`src/lib/access.ts`:** the security core. Tests: a signed token verifies; it fails after 12 hours, when tampered with, for a different page ID, or after the keypass changes; and an error is thrown when the secret is missing. These are pure functions, so no mocks are needed beyond the env var and the clock.
2. **The pure validators in `src/lib/pages.ts`:** `isPageId`, `normalizeFileName` (path stripping, 180-character limit), `isHtmlFileName`, `validateHtml` (empty input, null bytes, 1.5 MB limit) and `validateKeypass`.
3. **The server actions in `src/app/actions/pages.ts`:** the validation branches, ownership checks (deleting or updating another user's page), redirects for unauthenticated users, and the cookie options `unlockPage` sets.
4. **The view Route Handler:** the redirect when the cookie is missing or invalid, and the exact security headers when it's valid.
5. **The client components:** error display, pending state and form submission.

## Suggested dev dependencies

```
vitest @vitejs/plugin-react vite-tsconfig-paths jsdom
@testing-library/react @testing-library/user-event @testing-library/jest-dom
@electric-sql/pglite        # DB-backed tests
@playwright/test            # E2E / async Server Components
```
