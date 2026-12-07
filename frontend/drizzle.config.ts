import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

loadEnvConfig(process.cwd());

const databaseUrl = process.env.DATABASE_URL_UNPOOLED;

if (!databaseUrl) {
  throw new Error("Set DATABASE_URL_UNPOOLED to the direct connection before running Drizzle commands.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle/migrations",
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
