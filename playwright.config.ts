import { defineConfig, devices } from "@playwright/test";

// Smoke tests against the local dev server (DEV_MODE, seeded data). They reseed the local database.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:5188",
    trace: "retain-on-failure",
  },
  // Locally the installed Google Chrome is used; CI installs Playwright's Chromium.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, channel: process.env.CI ? undefined : "chrome" } }],
  webServer: {
    command: "npm run db:migrate:local && npm run dev",
    url: "http://localhost:5188",
    reuseExistingServer: true,
    timeout: 90_000,
  },
});
