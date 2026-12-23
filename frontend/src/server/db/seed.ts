import { loadEnvConfig } from "@next/env";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import { planCatalog, prepareOfficialCatalog, type StoredEntry } from "./seed-vocabulary";
import { prepareExpansionPreview } from "./vocabulary-expansion";
import { loadEditorialCatalog } from "./editorial-catalog";

const protectedTables = [
  "study_sessions", "study_attempts", "user_word_progress", "user_level_progress",
  "vocabulary_lists", "vocabulary_list_items",
];

const targetError = "Expected development database neondb on branch br-holy-shape-b6jokil2.";
const integrityError = "Catalog or learning integrity check failed.";
const backupError = "Editorial backup is missing, invalid, or differs from the target.";
const activeError = "Active challenges are still open. Wait until the current timer expires and retry.";
const receiptError = "Editorial rollback rehearsal is missing or invalid.";
const rolledBack = Symbol("editorial-rehearsal");

const hashFile = (contents: string) => createHash("sha256").update(contents).digest("hex");

function distribution(rows: StoredEntry[]) {
  return Object.fromEntries(["A1", "A2", "B1", "B2", "C1", "C2"].map(level => [
    level, rows.filter(row => row.level === level).length,
  ]));
}

function identities(rows: StoredEntry[]) {
  return createHash("sha256").update(JSON.stringify(rows.map(row => [row.id, row.word_key]))).digest("hex");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--expansion-check") {
    const { counts, total } = prepareExpansionPreview(true);
    console.info(JSON.stringify({ counts, total }));
    return;
  }
  const editorialVerify = args.length === 1 && args[0] === "--editorial-verify";
  const editorialMode = editorialVerify || ["--editorial-backup", "--editorial-rehearse", "--editorial-apply"].includes(args[0]);
  const backupPath = editorialMode && args.length === 2 ? args[1] : null;
  const backupMode = args[0] === "--editorial-backup";
  const rehearsal = args[0] === "--editorial-rehearse";
  const applyEditorial = args[0] === "--editorial-apply";
  const expansionPreview = args[0] === "--expansion-preview";
  if (args.length && !backupPath && !editorialVerify && (args.length !== 1 || (args[0] !== "--dry-run" && !expansionPreview))) {
    throw new Error("Use --dry-run, --expansion-preview, --expansion-check, or an editorial operation with a backup path.");
  }
  const dryRun = args[0] === "--dry-run" || expansionPreview || backupMode || editorialVerify;
  const expansion = expansionPreview ? prepareExpansionPreview() : null;
  const editorial = editorialMode ? loadEditorialCatalog() : null;
  const entries = editorial?.entries ?? expansion?.entries ?? prepareOfficialCatalog();
  const backupText = backupPath && !backupMode ? await readFile(backupPath, "utf8").catch(() => {
    throw new Error(backupError);
  }) : null;
  const backup = backupText ? JSON.parse(backupText) : null;
  const receipt = applyEditorial ? JSON.parse(await readFile(`${backupPath}.rehearsal.json`, "utf8").catch(() => {
    throw new Error(receiptError);
  })) : null;
  if (applyEditorial && (!backupText || receipt?.backupSha256 !== hashFile(backupText) ||
      receipt?.editorialSha256 !== editorial?.hash || receipt?.rollbackVerified !== true)) {
    throw new Error(receiptError);
  }
  loadEnvConfig(process.cwd());
  const { pool, withDbTransaction } = await import("./client");
  try {
    const execute = () => withDbTransaction(async tx => {
      const target = await tx.execute<{ allowed: boolean }>(sql`
        select current_database() = 'neondb'
          and current_setting('neon.branch_id', true) = 'br-holy-shape-b6jokil2' as allowed
      `);
      if (!target.rows[0]?.allowed) throw new Error(targetError);
      await tx.execute(sql`set local statement_timeout = '30s'`);
      if (!dryRun) {
        await tx.execute(sql`set local lock_timeout = '5s'`);
        await tx.execute(sql.raw(`lock table ${[...protectedTables, "words"].join(", ")} in share row exclusive mode`));
      }
      const inventory = async () => {
        const checks = protectedTables.map(table => sql`
          (select jsonb_build_array(count(*), md5(coalesce(string_agg(row_hash, '' order by row_hash), '')))
          from (select md5(to_jsonb(t)::text) as row_hash from ${sql.identifier(table)} t) snapshot)
        `);
        const result = await tx.execute(sql`
          select jsonb_build_array(${sql.join(checks, sql`, `)}) as tables,
            (select count(*)::int from user_word_progress where is_favorite) as favorites
        `);
        return { tables: Object.fromEntries(protectedTables.map((table, index) => [
          table, (result.rows[0].tables as unknown[])[index],
        ])), favorites: result.rows[0].favorites };
      };
      const readCatalog = async () => (await tx.execute<StoredEntry>(sql`
        select id, word_key, word, level, definition, definition_pt, example, example_translation,
          part_of_speech, metadata->'curation' as content, source_record from words order by id
      `)).rows;
      const catalogFingerprint = async () => (await tx.execute<{ hash: string }>(sql`
        select md5(coalesce(string_agg(md5(to_jsonb(w)::text), '' order by id), '')) as hash from words w
      `)).rows[0].hash;
      const before = await readCatalog();
      const catalogBefore = await catalogFingerprint();
      const protectedBefore = await inventory();
      const { changed, ...plan } = planCatalog(entries, before);
      const snapshots = async () => {
        const tables = ["words", ...protectedTables];
        const snapshot = await tx.execute<{ tables: unknown[] }>(sql`
          select jsonb_build_array(${sql.join(tables.map(table => sql`
            (select coalesce(jsonb_agg(row_data order by row_data::text), '[]'::jsonb)
              from (select to_jsonb(t) as row_data from ${sql.identifier(table)} t) snapshot)
          `), sql`, `)}) as tables
        `);
        return Object.fromEntries(tables.map((table, index) => [table, snapshot.rows[0].tables[index]]));
      };
      if (editorial && changed.length && ![prepareOfficialCatalog().length, editorial.entries.length].includes(before.length)) {
        throw new Error(integrityError);
      }
      if ((rehearsal || applyEditorial) && changed.length) {
        if (!backup || backup.branchId !== "br-holy-shape-b6jokil2" || backup.database !== "neondb" ||
            backup.rowFingerprint !== catalogBefore || !isDeepStrictEqual(backup.snapshot, await snapshots())) {
          throw new Error(backupError);
        }
        const active = await tx.execute<{ present: boolean }>(sql`
          select exists(select 1 from study_sessions where submitted_at is null and expires_at > clock_timestamp()) as present
        `);
        if (active.rows[0].present) throw new Error(activeError);
      }
      if (expansion && (before.length !== prepareOfficialCatalog().length || plan.updates.length ||
        plan.unchanged !== before.length)) {
        throw new Error("Expansion preview must preserve every original row unchanged.");
      }
      const report = {
        dryRun, database: "neondb", branchId: "br-holy-shape-b6jokil2",
        ...(expansion && { expansion: { count: expansion.total, distribution: expansion.counts, batchCounts: expansion.batchCounts } }),
        before: { count: before.length, distribution: distribution(before), idAndKeySha256: identities(before), rowFingerprint: catalogBefore, ...protectedBefore },
        ...(editorial ? { plannedInserts: plan.inserts.length, plannedUpdates: plan.updates.length, unchanged: plan.unchanged } : plan),
      };
      if (backupMode && backupPath) {
        const snapshot = await snapshots();
        await writeFile(backupPath, JSON.stringify({
          branchId: report.branchId, database: report.database, rowFingerprint: catalogBefore, snapshot,
        }), { encoding: "utf8", flag: "wx", mode: 0o600 });
        return { ...report, backupExported: true };
      }
      if (editorialVerify) {
        if (changed.length || before.length !== editorial?.entries.length) throw new Error(integrityError);
        return { ...report, verified: before.length };
      }
      if (dryRun) return report;

      if (changed.length) {
        const written = await tx.execute(sql`
          insert into words (id, word_key, word, level, definition, definition_pt, example, example_translation,
            part_of_speech, metadata, source_record)
          select coalesce(existing.id, case when ${rehearsal}
            then ((select coalesce(max(id), 0) from words) + row_number() over (order by c.word_key))::int
            else nextval(pg_get_serial_sequence('words', 'id'))::int end),
            c.word_key, c.word, c.level, c.definition, c.definition_pt, c.example, c.example_translation,
            c.part_of_speech, jsonb_build_object('curation', c.content)
            || case when ${editorialMode} then jsonb_build_object('editorialAppliedAt', clock_timestamp()) else '{}'::jsonb end,
            c.source_record
          from jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) as c(
            word_key text, word text, level cefr_level, definition text, definition_pt text, example text,
            example_translation text, part_of_speech text, content jsonb, source_record jsonb
          ) left join words existing on existing.word_key = c.word_key
          on conflict (word_key) do update set
            word = excluded.word, level = excluded.level, definition = excluded.definition, definition_pt = excluded.definition_pt,
            example = excluded.example, example_translation = excluded.example_translation,
            part_of_speech = excluded.part_of_speech,
            metadata = coalesce(words.metadata, '{}'::jsonb) || excluded.metadata
              -- History uses the first application date to show the headword of older attempts.
              || jsonb_strip_nulls(jsonb_build_object('editorialAppliedAt', words.metadata->'editorialAppliedAt')),
            updated_at = now()
          returning id
        `);
        if (written.rows.length !== changed.length) throw new Error(integrityError);
      }
      const after = await readCatalog();
      const catalogAfter = await catalogFingerprint();
      const oldKeys = new Set(before.map(row => row.word_key));
      if (identities(before) !== identities(after.filter(row => oldKeys.has(row.word_key))) ||
        planCatalog(entries, after).changed.length || (!changed.length && catalogBefore !== catalogAfter) ||
        !isDeepStrictEqual(protectedBefore, await inventory())) {
        throw new Error(integrityError);
      }
      if (editorial && (after.length !== 1000 || !isDeepStrictEqual(distribution(after), editorial.counts))) {
        throw new Error(integrityError);
      }
      if (rehearsal) {
        if (!changed.length) throw new Error(backupError);
        throw rolledBack;
      }
      return {
        ...report, inserted: plan.inserts.length, updated: plan.updates.length, integrityPreserved: true,
        after: { count: after.length, distribution: distribution(after), idAndKeySha256: identities(after), rowFingerprint: catalogAfter },
      };
    }, dryRun ? { accessMode: "read only", isolationLevel: "repeatable read" } : undefined);
    try {
      console.info(JSON.stringify(await execute()));
    } catch (error) {
      if (error !== rolledBack || !backupPath || !backupText) throw error;
      const verified = await withDbTransaction(async tx => {
        const result = await tx.execute<{ wordsUnchanged: boolean; learningUnchanged: boolean }>(sql`
          select
            (select coalesce(jsonb_agg(row_data order by row_data::text), '[]'::jsonb) from
              (select to_jsonb(w) as row_data from words w) snapshot) = ${JSON.stringify(backup.snapshot.words)}::jsonb as "wordsUnchanged",
            ${sql.join(protectedTables.map(table => sql`
              (select coalesce(jsonb_agg(row_data order by row_data::text), '[]'::jsonb) from
                (select to_jsonb(t) as row_data from ${sql.identifier(table)} t) snapshot)
                = ${JSON.stringify(backup.snapshot[table])}::jsonb
            `), sql` and `)} as "learningUnchanged"
          where current_database() = 'neondb' and current_setting('neon.branch_id', true) = 'br-holy-shape-b6jokil2'
        `);
        return result.rows[0]?.wordsUnchanged && result.rows[0].learningUnchanged;
      }, { accessMode: "read only", isolationLevel: "repeatable read" });
      if (!verified) throw new Error(integrityError);
      await writeFile(`${backupPath}.rehearsal.json`, JSON.stringify({
        backupSha256: hashFile(backupText), editorialSha256: editorial?.hash, rollbackVerified: true,
      }), { encoding: "utf8", flag: "wx", mode: 0o600 });
      console.info(JSON.stringify({ rehearsed: true, validatedCatalog: 1000, rollbackVerified: true }));
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const messages = [targetError, integrityError, backupError, activeError, receiptError, "Unexpected lexical identity or original record.",
    "Expansion preview must preserve every original row unchanged.",
    "Use --dry-run, --expansion-preview, --expansion-check, or an editorial operation with a backup path."];
  const reportable = error instanceof Error && (messages.includes(error.message) || error.message.startsWith("Expected 2000 entries per level"));
  console.error(reportable ? error.message : "Official vocabulary seed failed.");
  process.exitCode = 1;
});
