import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "../../.artifacts/server-results",
  workers: 1,
  forbidOnly: process.env.CI !== undefined,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    // Both servers drop the events of a headless browser as a bot's.
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4520",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium" }],
  webServer: {
    command:
      "pnpm exec vite tests/servers/page --host 127.0.0.1 --port 4520 --strictPort",
    cwd: "../..",
    url: "http://127.0.0.1:4520",
    timeout: 60_000,
  },
});
