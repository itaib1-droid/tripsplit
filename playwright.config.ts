import { defineConfig, devices } from "@playwright/test";

const PORT = 3000;
const baseURL = `http://127.0.0.1:${PORT}`;

/**
 * E2E runs against the LOCAL Supabase stack (supabase start) seeded by
 * supabase/seed_e2e.sql. The app is built and served through
 * e2e/with-local-env.sh so both the server and the client bundle point at the
 * local stack — important for the realtime test.
 *
 * Determinism first (the project's "zero flaky" rule): one worker over the
 * shared seeded DB, and no retries, so a green run is genuinely green and a
 * failure is a real defect rather than something a retry papered over.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // The app must already be built (npm run build through with-local-env.sh).
    command: "bash e2e/with-local-env.sh npm run start -- -p 3000",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
