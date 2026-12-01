import { defineConfig, devices } from "@playwright/test";

/* End-to-end tests: real browser journeys against a real (test) database. They run on every push (GitHub
 * Actions, against a fresh local Supabase with every update applied) and can be run by hand:
 *   E2E_BASE_URL=http://localhost:3000 npx playwright test
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY for the setup. */

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // the journeys share one test club
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "e2e/report" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
    // The clubs are in Australia: run the browser on Sydney time, so "today" matches the club's today.
    timezoneId: "Australia/Sydney",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
});
