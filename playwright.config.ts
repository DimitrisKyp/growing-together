import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { AUTH_SECRET, BASE_URL, PORT } from "./e2e/server";

if (!process.env.TEST_DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

// Tests of the finished app, in a real browser and with real requests. They run against the last build, and use (and wipe)
// the test database, like the tests in tests/.
export default defineConfig({
  testDir: "e2e",
  outputDir: "node_modules/.cache/playwright",
  // They share one database.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  timeout: 120_000,
  use: {
    baseURL: BASE_URL,
    // Edge is on every Windows PC. CI downloads Chromium.
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    url: `${BASE_URL}/en`,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      BETTER_AUTH_SECRET: AUTH_SECRET,
      BETTER_AUTH_URL: BASE_URL,
      EMAIL_TRANSPORT: "console",
      // Empty, so that nothing in .env.local can send anything.
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      CRON_SECRET: "",
      ALERT_EMAIL: "",
    },
  },
});
