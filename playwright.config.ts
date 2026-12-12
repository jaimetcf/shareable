import { defineConfig, devices } from "@playwright/test";

import { E2E_DATABASE_URL } from "./e2e_tests/e2e-database";

// The tests run their own copy of the app on port 3100, not 3000, so they
// never reuse an app you're running for development (`npm run dev` on 3000),
// which uses your own database.
const E2E_PORT = 3100;
const baseURL = `http://localhost:${E2E_PORT}`;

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
    // (`npm run test:e2e` does both). Locally, an E2E app still running on
    // port 3100 from an earlier run is reused.
    command: `npm run start -- --port ${E2E_PORT}`,
    url: baseURL,
    // These override .env, so the app under test uses the E2E database
    // (the shareable-e2e-pg container, see e2e_tests/e2e-database.ts) and its
    // own address. BETTER_AUTH_SECRET still comes from .env.
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: baseURL,
    },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
