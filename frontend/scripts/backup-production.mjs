// Copies the production database to a private folder outside the repository. It only reads.
//   node scripts/backup-production.mjs <folder> [folder with the PostgreSQL tools]
// The direct connection comes from .env.neon-production.local, which Git ignores. It reaches pg_dump
// through the environment, so it never shows up in the command line or in the output.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, isAbsolute } from "node:path";
import { parseEnv } from "node:util";
import { Client } from "@neondatabase/serverless";
import { assertDatabase } from "./deploy-target.mjs";

const [folder, tools = ""] = process.argv.slice(2);
if (!folder) throw new Error("Usage: node scripts/backup-production.mjs <folder> [folder with the PostgreSQL tools]");
const target = resolve(folder);
const inside = relative(resolve(import.meta.dirname, "../.."), target);
if (!inside.startsWith("..") && !isAbsolute(inside)) throw new Error("Choose a folder outside the repository.");

const url = new URL(parseEnv(readFileSync(".env.neon-production.local", "utf8")).PRODUCTION_DATABASE_URL_UNPOOLED ?? "");
const hide = text => [url.password, decodeURIComponent(url.password), url.hostname].reduce((all, secret) => all.replaceAll(secret, "[hidden]"), text);

const client = new Client({ connectionString: url.href });
await client.connect();
const { rows: [server] } = await client.query("select current_database() as database, current_setting('neon.project_id', true) as project, current_setting('neon.branch_id', true) as branch");
assertDatabase("production", server);
const { rows: tables } = await client.query("select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'drizzle') order by 1");
const counts = {};
for (const { name } of tables) counts[name] = (await client.query(`select count(*)::int as total from ${name}`)).rows[0].total;
await client.end();

const run = (tool, args, env = {}) => {
  const result = spawnSync(tool, args, {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env }, encoding: "utf8", maxBuffer: 1 << 30,
  });
  if (result.error || result.status) throw new Error(`${tool} failed: ${hide(result.stderr || String(result.error))}`);
  return result.stdout;
};

mkdirSync(target, { recursive: true });
if (process.platform === "win32") run("icacls", [target, "/inheritance:r", "/grant:r", `${process.env.USERNAME}:(OI)(CI)F`]);
const file = join(target, `guessword-production-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`);
run(join(tools, "pg_dump"), ["-Fc", "--no-owner", "--no-privileges", "-f", `${file}.dump`], {
  PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: url.pathname.slice(1), PGSSLMODE: "require",
});
const listed = run(join(tools, "pg_restore"), ["--list", `${file}.dump`]).split("\n").filter(line => / TABLE DATA /.test(line)).length;
if (listed !== tables.length) throw new Error(`The backup lists ${listed} tables, but the database has ${tables.length}.`);

// Neon stores an internal option on columns, and any other PostgreSQL refuses it. The .sql copy
// leaves it out, so it can be restored anywhere: psql -v ON_ERROR_STOP=1 -d <empty database> -f <file>.
const internal = /^ALTER TABLE ONLY \S+ ALTER COLUMN \S+ SET \(pg_attver=\d+\);\r?\n/gm;
writeFileSync(`${file}.sql`, run(join(tools, "pg_restore"), ["--no-owner", "--no-privileges", "-f", "-", `${file}.dump`]).replace(internal, ""), { mode: 0o600 });
const sums = ["dump", "sql"].map(type => `${createHash("sha256").update(readFileSync(`${file}.${type}`)).digest("hex")}  ${type}`);
writeFileSync(`${file}.txt`, `${sums.join("\n")}\n${JSON.stringify(counts, null, 1)}\n`, { mode: 0o600 });
console.log(`Backup of ${tables.length} tables: ${file}.dump and .sql`);
console.log(JSON.stringify(counts));
