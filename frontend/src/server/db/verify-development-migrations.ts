import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { loadEnvConfig } from "@next/env";
import { Pool } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";

const database = "neondb";
const branch = "br-holy-shape-b6jokil2";

async function verify() {
  loadEnvConfig(process.cwd());
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("Missing direct Neon URL");
  const migrations = readMigrationFiles({ migrationsFolder: "./drizzle/migrations" });
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const connection = await pool.connect();
    try {
      const target = await connection.query(
        "select current_database()=$1 and current_setting('neon.branch_id', true)=$2 as allowed",
        [database, branch],
      );
      if (!target.rows[0]?.allowed) throw new Error("Unexpected Neon database");

      const journal = await connection.query("select hash, created_at from drizzle.__drizzle_migrations order by created_at");
      if (!isDeepStrictEqual(journal.rows.map(row => [row.hash, Number(row.created_at)]),
        migrations.map(migration => [migration.hash, migration.folderMillis]))) throw new Error("Migration journal differs");

      const schema = `migration_check_${randomUUID().replaceAll("-", "")}`;
      const signature = async (name: string) => (await connection.query(`
        select
          (select jsonb_agg(table_name order by table_name) from information_schema.tables
            where table_schema=$1 and table_type='BASE TABLE') as tables,
          (select jsonb_agg(jsonb_build_array(table_name,column_name,data_type,is_nullable,
            character_maximum_length,udt_name) order by table_name,ordinal_position)
            from information_schema.columns where table_schema=$1) as columns,
          (select jsonb_agg(jsonb_build_array(c.relname,k.conname,k.contype,k.convalidated) order by c.relname,k.conname)
            from pg_constraint k join pg_class c on c.oid=k.conrelid
            join pg_namespace n on n.oid=c.relnamespace where n.nspname=$1) as constraints,
          (select jsonb_agg(indexname order by indexname) from pg_indexes where schemaname=$1) as indexes,
          (select jsonb_agg(jsonb_build_array(t.typname,e.enumlabel) order by t.typname,e.enumsortorder)
            from pg_enum e join pg_type t on t.oid=e.enumtypid
            join pg_namespace n on n.oid=t.typnamespace where n.nspname=$1) as enumLabels
      `, [name])).rows[0];

      await connection.query("begin");
      let replay;
      try {
        await connection.query("set local statement_timeout = '15s'");
        await connection.query(`create schema "${schema}"`);
        await connection.query(`set local search_path to "${schema}"`);
        for (const migration of migrations) {
          for (const statement of migration.sql) {
            if (statement.trim()) await connection.query(statement.replaceAll('"public".', `"${schema}".`));
          }
        }
        replay = await signature(schema);
        if (!replay.tables?.includes("words") || !isDeepStrictEqual(replay, await signature("public"))) {
          throw new Error("Replay schema differs from development");
        }
      } finally {
        await connection.query("rollback");
      }
      const residual = await connection.query("select exists(select 1 from pg_namespace where nspname=$1) as present", [schema]);
      if (residual.rows[0]?.present) throw new Error("Replay schema was not rolled back");
      console.info(JSON.stringify({
        branch, database, migrations: migrations.length,
        tables: replay.tables.length, columns: replay.columns.length,
        constraints: replay.constraints.length, indexes: replay.indexes.length, rolledBack: true,
      }));
    } finally {
      connection.release();
    }
  } finally {
    await pool.end();
  }
}

verify().catch((error: unknown) => {
  const diagnostics = ["Missing direct Neon URL", "Unexpected Neon database", "Migration journal differs",
    "Replay schema differs from development", "Replay schema was not rolled back"];
  console.error(error instanceof Error && diagnostics.includes(error.message) ? error.message : "Development migration verification failed.");
  process.exitCode = 1;
});
