import { drizzle } from "drizzle-orm/neon-serverless";
import { ApplicationPool } from "./pool";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before using the database.");
}

const globalForDatabase = globalThis as typeof globalThis & {
  guessWordNeonPool?: ApplicationPool;
};

export const pool = globalForDatabase.guessWordNeonPool ?? new ApplicationPool({
  connectionString: databaseUrl,
  max: 1,
});

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.guessWordNeonPool = pool;
}

export const db = drizzle({ client: pool, schema });

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type TransactionConfig = Parameters<typeof db.transaction>[1];

export async function withDbTransaction<T>(run: (tx: Transaction) => Promise<T>, config?: TransactionConfig): Promise<T> {
  // Lease a connection explicitly. Drizzle's Pool instanceof check can fail
  // when a server bundler resolves two copies of the Neon driver's exports.
  const client = await pool.connect();
  try {
    return await drizzle({ client, schema }).transaction(run, config);
  } finally {
    client.release();
  }
}
