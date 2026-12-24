import { pathToFileURL } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

if (process.env.GUESSWORD_NEON_INTEGRATION === "1") {
  loadEnvConfig(process.cwd(), true);
}

const baseURL = "http://127.0.0.1:3100";
const serverCommand = process.env.GUESSWORD_E2E_USE_BUILD === "1" ? "start" : "dev";

// Opt-in: mail is captured as files in this private folder, outside the repository, and never sent.
const capturedMail: Record<string, string> = process.env.GW_MAIL_OUTBOX ? {
  GW_MAIL_OUTBOX: process.env.GW_MAIL_OUTBOX,
  NODE_OPTIONS: `--import=${pathToFileURL("e2e/support/capture-mail.mjs").href}`,
  RESEND_API_KEY: "test-key-without-value",
  AUTH_EMAIL_FROM: "GuessWord <nao-responda@guessword.test>",
} : {};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testMatch: /compatibility\.spec\.ts$/, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testMatch: /compatibility\.spec\.ts$/, use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `npm run ${serverCommand} -- --hostname 127.0.0.1 --port 3100`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI && process.env.GUESSWORD_NEON_INTEGRATION !== "1",
    timeout: 120_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://guessword:guessword@127.0.0.1:5432/guessword",
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "test-secret-change-this-before-deploy-32-chars",
      ...capturedMail,
    },
  },
});
