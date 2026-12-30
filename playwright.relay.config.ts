import { defineConfig, devices } from "@playwright/test";

// Discover and messaging with a relay configured. The default config builds without one, so these specs
// skip there. relay-sql.spec.ts talks to the real Edge entry on the real hosted SQL; the other three use
// an in-memory relay behind route interception for the failure cases (offline, lost response, two tabs).
const appPort = Number(process.env.EIC_APP_PORT ?? 5173);
const origin = `http://localhost:${appPort}`;
process.env.EIC_LOCAL_RELAY_TEST = "1";

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["relay-sql.spec.ts", "relay-local.spec.ts", "discover-two-vault.spec.ts", "auto-local2043.spec.ts"],
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["github"], ["html"]] : [["list"]],
  use: { baseURL: origin, trace: "retain-on-failure" },
  webServer: [
    {
      command: `npm run dev --workspace web -- --port ${appPort} --strictPort`,
      url: origin,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { VITE_EIC_RELAY_ENDPOINT: "http://127.0.0.1:54321", VITE_EIC_TURNSTILE_SITE_KEY: "synthetic-site-key" },
    },
    {
      command: "node e2e/support/sql-relay-server.mjs",
      url: "http://127.0.0.1:54321/healthz",
      timeout: 60_000,
      reuseExistingServer: false,
      stdout: "pipe",
      env: { APP_ORIGIN: origin },
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
