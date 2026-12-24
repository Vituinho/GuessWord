/**
 * Prepares an empty Neon branch for production: every migration plus the official catalog.
 *
 *   npx tsx src/server/db/publish-production.ts --branch <id> --check     read only: target is right and empty
 *   npx tsx src/server/db/publish-production.ts --branch <id> --rehearse  everything, then rollback
 *   npx tsx src/server/db/publish-production.ts --branch <id> --apply     everything, in a single transaction
 *   npx tsx src/server/db/publish-production.ts --branch <id> --verify    read only: published result
 *
 * The connection is read only from PRODUCTION_DATABASE_URL_UNPOOLED in .env.neon-production.local,
 * a file that Git ignores and Next.js does not load.
 */
import { readFileSync } from "node:fs";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { Pool, type PoolClient } from "@neondatabase/serverless";
import { getTableName, is } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { PgTable } from "drizzle-orm/pg-core";
import { loadEditorialCatalog } from "./editorial-catalog";
import { assertBranchArgument, assertConnection, assertTarget, numberCatalog, PublishError, type Target } from "./production-target";
import * as schema from "./schema";
import { planCatalog, type StoredEntry } from "./seed-vocabulary";

const MODES = ["--check", "--rehearse", "--apply", "--verify"] as const;
const migrations = readMigrationFiles({ migrationsFolder: "./drizzle/migrations" });
const catalog = loadEditorialCatalog();
const entries = numberCatalog(catalog.entries);
const tables = [...new Set(Object.values(schema).flatMap(value => is(value, PgTable) ? [getTableName(value)] : []))].sort();

function readEnv(file: string): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

async function identify(client: PoolClient, branch: string) {
  const { rows } = await client.query<Target>(`
    select current_database() as database, current_setting('neon.project_id', true) as project,
      current_setting('neon.branch_id', true) as branch`);
  assertTarget(rows[0], branch);
}

/** Any relation, routine, type or schema that did not come with the server or an extension. */
async function assertEmpty(client: PoolClient) {
  const { rows } = await client.query<{ found: string[] }>(`
    with spaces as (select oid, nspname from pg_namespace
      where nspname !~ '^pg_' and nspname <> 'information_schema'),
    objects as (
      select 'schema ' || nspname as name, 'pg_namespace'::regclass as class, oid from spaces where nspname <> 'public'
      union all select 'relation ' || nspname || '.' || relname, 'pg_class'::regclass, c.oid from pg_class c join spaces s on s.oid = relnamespace
      union all select 'routine ' || nspname || '.' || proname, 'pg_proc'::regclass, p.oid from pg_proc p join spaces s on s.oid = pronamespace
      union all select 'type ' || nspname || '.' || typname, 'pg_type'::regclass, t.oid from pg_type t join spaces s on s.oid = typnamespace)
    select coalesce(array_agg(name order by name), '{}') as found from objects o
    where not exists (select 1 from pg_depend d where d.classid = o.class and d.objid = o.oid and d.deptype = 'e')`);
  if (rows[0].found.length) {
    throw new PublishError(`Refused: the target is not empty (${rows[0].found.length} objects, first: ${rows[0].found.slice(0, 5).join(", ")}).`);
  }
}

async function publish(client: PoolClient) {
  // Same journal that drizzle-kit keeps, so later migrations continue from here.
  await client.query(`create schema drizzle`);
  await client.query(`create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`);
  for (const migration of migrations) {
    for (const statement of migration.sql) if (statement.trim()) await client.query(statement);
    await client.query(`insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)`, [migration.hash, migration.folderMillis]);
  }
  await client.query(`
    insert into words (id, word_key, word, level, definition, definition_pt, example, example_translation,
      part_of_speech, metadata, source_record)
    select id, word_key, word, level, definition, definition_pt, example, example_translation, part_of_speech,
      jsonb_build_object('curation', content, 'editorialAppliedAt', clock_timestamp()), source_record
    from jsonb_to_recordset($1::jsonb) as c(id int, word_key text, word text, level cefr_level, definition text,
      definition_pt text, example text, example_translation text, part_of_speech text, content jsonb, source_record jsonb)
    order by id`, [JSON.stringify(entries)]);
  await client.query(`select setval(pg_get_serial_sequence('words', 'id'), (select max(id) from words))`);
}

async function verify(client: PoolClient) {
  const fail = (what: string): never => { throw new PublishError(`Verification failed: ${what}.`); };
  const journal = await client.query(`select hash, created_at from drizzle.__drizzle_migrations order by id`);
  if (!isDeepStrictEqual(journal.rows.map(row => [row.hash, Number(row.created_at)]),
    migrations.map(migration => [migration.hash, migration.folderMillis]))) fail("migration journal");
  const present = await client.query(`select table_name from information_schema.tables where table_schema = 'public' order by 1`);
  if (!isDeepStrictEqual(present.rows.map(row => row.table_name).sort(), tables)) fail("tables");
  const { rows } = await client.query<StoredEntry>(`
    select id, word_key, word, level, definition, definition_pt, example, example_translation,
      part_of_speech, metadata->'curation' as content, source_record from words order by id`);
  if (rows.length !== entries.length || planCatalog(catalog.entries, rows).changed.length) fail("catalog content");
  if (rows.some((row, index) => row.id !== entries[index].id || row.word_key !== entries[index].word_key)) fail("word numbering");
  const levels = Object.fromEntries(Object.keys(catalog.counts).map(level => [level, rows.filter(row => row.level === level).length]));
  if (!isDeepStrictEqual(levels, catalog.counts)) fail("CEFR distribution");
  const otherRows: Record<string, number> = {};
  for (const table of tables.filter(name => name !== "words")) {
    otherRows[table] = (await client.query(`select count(*)::int as n from "${table}"`)).rows[0].n;
  }
  return { migrations: journal.rows.length, tables: tables.length, words: rows.length, levels, otherRows };
}

async function main() {
  const args = process.argv.slice(2);
  const mode = MODES.find(value => value === args[2]);
  if (args.length !== 3 || args[0] !== "--branch" || !mode) throw new PublishError(`Usage: --branch <id> ${MODES.join("|")}`);
  const branch: string | undefined = args[1];
  assertBranchArgument(branch);
  const url = readEnv(".env.neon-production.local").PRODUCTION_DATABASE_URL_UNPOOLED;
  const development = readEnv(".env.local");
  assertConnection(url, [development.DATABASE_URL, development.DATABASE_URL_UNPOOLED]);

  const writes = mode === "--rehearse" || mode === "--apply";
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const client = await pool.connect();
    try {
      await client.query(writes ? "begin" : "begin transaction isolation level repeatable read read only");
      try {
        await identify(client, branch);
        await client.query("set local statement_timeout = '30s'");
        await client.query("set local lock_timeout = '5s'");
        await client.query("set local search_path to public");
        if (writes) await client.query("select pg_advisory_xact_lock(hashtext('guessword-publish-production'))");
        if (mode !== "--verify") await assertEmpty(client);
        if (writes) await publish(client);
        const result = mode === "--check" ? { empty: true } : await verify(client);
        if (writes && "otherRows" in result && Object.values(result.otherRows).some(Boolean)) {
          throw new PublishError("Verification failed: unexpected rows outside the catalog.");
        }
        await client.query(mode === "--apply" ? "commit" : "rollback");
        console.info(JSON.stringify({ mode, branch, project: "guessword-dev", committed: mode === "--apply", ...result }, null, 2));
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw error;
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  console.error(error instanceof PublishError ? error.message : `Production publication failed (${typeof code === "string" ? code : "no code"}).`);
  process.exitCode = 1;
});
