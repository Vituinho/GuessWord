// Read-only check that runs before the Vercel build. New code over an old schema breaks study,
// so the deployment stops instead. It logs the target's identity, never the connection string.
import { neon } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";

async function check() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured for this environment.");
  const sql = neon(process.env.DATABASE_URL);
  const [target] = await sql`
    select current_database() as database, current_setting('neon.branch_id', true) as branch,
      to_regclass('drizzle.__drizzle_migrations') is not null as journal`;
  console.info(`Database ${target.database}, Neon branch ${target.branch}.`);
  const applied = new Set(target.journal
    ? (await sql`select created_at from drizzle.__drizzle_migrations`).map(row => Number(row.created_at))
    : []);
  const migrations = readMigrationFiles({ migrationsFolder: "./drizzle/migrations" });
  const missing = migrations.filter(migration => !applied.has(migration.folderMillis)).length;
  if (missing) throw new Error(`The database is missing ${missing} of ${migrations.length} migrations.`);
  const [catalog] = await sql`select count(*)::int as words from words`;
  console.info(`${migrations.length} migrations applied, ${catalog.words} words.`);
  if (!catalog.words) throw new Error("The vocabulary catalog is empty.");
}

check().catch(error => {
  console.error(error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/gi, "[url]") : "Database check failed.");
  process.exitCode = 1;
});
