// Read-only check that runs before the Vercel build. The deployment stops if the environment points to
// the wrong Neon branch, or if new code would run over an old schema, which breaks study.
// Production is also refused while a required setting or a legal field is missing.
// It logs the target's identity, never the connection string.
import { neon } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";
import legal from "../src/config/legal.json" with { type: "json" };
import { assertDatabase, DeployCheckError, missingForProduction, resolveEnvironment } from "./deploy-target.mjs";

async function check() {
  const environment = resolveEnvironment(process.env.VERCEL_ENV, process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new DeployCheckError("DATABASE_URL is not configured for this environment.");
  const sql = neon(process.env.DATABASE_URL);
  const [target] = await sql`
    select current_database() as database, current_setting('neon.project_id', true) as project,
      current_setting('neon.branch_id', true) as branch,
      to_regclass('drizzle.__drizzle_migrations') is not null as journal`;
  console.info(`Environment ${environment}, database ${target.database}, Neon branch ${target.branch}.`);
  assertDatabase(environment, target);
  const applied = new Set(target.journal
    ? (await sql`select created_at from drizzle.__drizzle_migrations`).map(row => Number(row.created_at))
    : []);
  const migrations = readMigrationFiles({ migrationsFolder: "./drizzle/migrations" });
  const missing = migrations.filter(migration => !applied.has(migration.folderMillis)).length;
  if (missing) throw new DeployCheckError(`The database is missing ${missing} of ${migrations.length} migrations.`);
  const [catalog] = await sql`select count(*)::int as words from words`;
  console.info(`${migrations.length} migrations applied, ${catalog.words} words.`);
  if (!catalog.words) throw new DeployCheckError("The vocabulary catalog is empty.");
  const pending = environment === "production" ? missingForProduction(process.env, legal) : [];
  if (pending.length) throw new DeployCheckError(`Production is not ready. Missing: ${pending.join("; ")}.`);
}

check().catch(error => {
  // Driver messages may quote the connection, so only their code is shown.
  console.error(error instanceof DeployCheckError ? error.message : `Database check failed (${error?.code ?? error?.name ?? "unknown"}).`);
  process.exitCode = 1;
});
