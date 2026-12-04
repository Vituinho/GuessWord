import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

if (process.env.GUESSWORD_NEON_INTEGRATION === "1") {
  loadEnvConfig(process.cwd(), true);
}

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    reuseExistingServer: !process.env.CI && process.env.GUESSWORD_NEON_INTEGRATION !== "1",
    timeout: 120_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://guessword:guessword@127.0.0.1:5432/guessword",
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "test-secret-change-this-before-deploy-32-chars",
    },
  },
});
