import { loadEnvConfig } from "@next/env";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import { planCatalog, prepareOfficialCatalog, type StoredEntry } from "./seed-vocabulary";

const protectedTables = [
  "study_sessions", "study_attempts", "user_word_progress", "user_level_progress",
  "vocabulary_lists", "vocabulary_list_items",
];

const targetError = "Expected development database neondb on branch br-holy-shape-b6jokil2.";
const integrityError = "Catalog or learning integrity check failed.";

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
  if (args.length && (args.length !== 1 || args[0] !== "--dry-run")) throw new Error("Use --dry-run or no arguments.");
  const dryRun = args[0] === "--dry-run";
  const entries = prepareOfficialCatalog();
  loadEnvConfig(process.cwd());
  const { pool, withDbTransaction } = await import("./client");
  try {
    const result = await withDbTransaction(async tx => {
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
      const report = {
        dryRun, database: "neondb", branchId: "br-holy-shape-b6jokil2",
        before: { count: before.length, distribution: distribution(before), idAndKeySha256: identities(before), rowFingerprint: catalogBefore, ...protectedBefore },
        ...plan,
      };
      if (dryRun) return report;

      if (changed.length) {
        const written = await tx.execute(sql`
          insert into words (word_key, word, level, definition, definition_pt, example, example_translation,
            part_of_speech, metadata, source_record)
          select word_key, word, level, definition, definition_pt, example, example_translation, part_of_speech,
            jsonb_build_object('curation', content), source_record
          from jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) as c(
            word_key text, word text, level cefr_level, definition text, definition_pt text, example text,
            example_translation text, part_of_speech text, content jsonb, source_record jsonb
          )
          on conflict (word_key) do update set
            level = excluded.level, definition = excluded.definition, definition_pt = excluded.definition_pt,
            example = excluded.example, example_translation = excluded.example_translation,
            part_of_speech = excluded.part_of_speech,
            metadata = coalesce(words.metadata, '{}'::jsonb) || excluded.metadata, updated_at = now()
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
      return {
        ...report, inserted: plan.inserts.length, updated: plan.updates.length, integrityPreserved: true,
        after: { count: after.length, distribution: distribution(after), idAndKeySha256: identities(after), rowFingerprint: catalogAfter },
      };
    }, dryRun ? { accessMode: "read only", isolationLevel: "repeatable read" } : undefined);
    console.info(JSON.stringify(result));
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const messages = [targetError, integrityError, "Unexpected lexical identity or original record.", "Use --dry-run or no arguments."];
  console.error(error instanceof Error && messages.includes(error.message) ? error.message : "Official vocabulary seed failed.");
  process.exitCode = 1;
});
