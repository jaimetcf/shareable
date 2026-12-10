import { defineConfig, devices } from "@playwright/test";

// The app and the tests share the settings in .env (DATABASE_URL,
// BETTER_AUTH_SECRET, BETTER_AUTH_URL). Next.js reads .env on its own.
const baseURL = "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e_tests",
  globalSetup: "./e2e_tests/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // Test the production build, as users get it. Run `npm run build` first
    // (`npm run test:e2e` does both). If the app is already running on
    // port 3000 (for example `npm run dev`), it is reused locally.
    command: "npm run start",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
