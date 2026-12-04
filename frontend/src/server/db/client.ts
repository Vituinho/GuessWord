import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before using the database.");
}

const globalForDatabase = globalThis as typeof globalThis & {
  guessWordNeonPool?: Pool;
};

export const pool = globalForDatabase.guessWordNeonPool ?? new Pool({
  connectionString: databaseUrl,
  max: 1,
});

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.guessWordNeonPool = pool;
}

export const db = drizzle({ client: pool, schema });
