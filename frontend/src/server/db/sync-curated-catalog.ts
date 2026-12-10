import { loadEnvConfig } from "@next/env";
import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import original from "@/lib/vocabulary-data.json";
import candidate from "@/lib/vocabulary-data-v2.json";
import { assertCuratedCatalog, type CuratedRecord } from "@/domain/vocabulary/curation";

loadEnvConfig(process.cwd());

const protectedTables = ["study_attempts", "study_sessions", "user_word_progress", "user_level_progress", "vocabulary_lists", "vocabulary_list_items"];

async function main() {
  const records = candidate as CuratedRecord[];
  assertCuratedCatalog(original, records);
  const { pool, withDbTransaction } = await import("./client");
  try {
    const result = await withDbTransaction(async tx => {
      const target = await tx.execute<{ allowed: boolean }>(sql`
        select current_database()='neondb' and current_setting('neon.branch_id',true)='br-holy-shape-b6jokil2' as allowed
      `);
      if (!target.rows[0]?.allowed) throw new Error("Unexpected database.");
      // Concurrent writes must not cause a false integrity comparison or cross this release.
      await tx.execute(sql.raw(`lock table words, ${protectedTables.join(", ")} in share row exclusive mode`));
      const fingerprint = async () => {
        const tables = ["words", ...protectedTables];
        const checks = tables.map(table => {
          const row = table === "words" ? "jsonb_build_array(id,word,word_key,source_record)::text" : "to_jsonb(t)::text";
          return sql`(select jsonb_build_array(count(*),md5(coalesce(string_agg(r, '' order by r), ''))) from
            (select md5(${sql.raw(row)}) as r from ${sql.identifier(table)} t) protected)`;
        });
        return (await tx.execute(sql`select jsonb_build_array(${sql.join(checks, sql`, `)}) as integrity`)).rows[0]?.integrity;
      };
      const before = await fingerprint();
      const { rows } = await tx.execute<{ word: string; word_key: string; level: string; source_record: object }>(sql`
        select word,word_key,level,source_record from words
      `);
      const byKey = new Map(rows.map(row => [row.word_key, row]));
      const expectedLevels = new Map(records.map(row => [row.word, row.level]));
      if (rows.length !== original.length || !original.every(row => {
        const saved = byKey.get(row.word.trim().toLowerCase());
        return saved?.word === row.word && (saved.level === row.level || saved.level === expectedLevels.get(row.word)) && isDeepStrictEqual(saved.source_record, row);
      })) throw new Error("Catalog identities or original records differ.");
      const payload = records.filter(row => row.review.status === "reviewed").map(row => ({
        word: row.word, level: row.level, definition: row.definition, definition_pt: row.definition_pt, example: row.example,
        example_translation: row.example_translation, part_of_speech: row.part_of_speech,
        content: { ...(row.lexical ?? {}), review: row.review, authorship: "guessword-editorial", translation: "original-pt-BR" },
      }));
      const updated = await tx.execute(sql`
        update words as w set level=c.level, definition=c.definition, definition_pt=c.definition_pt, example=c.example,
          example_translation=c.example_translation, part_of_speech=c.part_of_speech,
          metadata=coalesce(w.metadata, '{}'::jsonb) || jsonb_build_object('curation', c.content), updated_at=now()
        from jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) as c(
          word text, level cefr_level, definition text, definition_pt text, example text, example_translation text, part_of_speech text, content jsonb
        )
        where w.word=c.word and (w.level,w.definition,w.definition_pt,w.example,w.example_translation,w.part_of_speech,w.metadata->'curation')
          is distinct from (c.level,c.definition,c.definition_pt,c.example,c.example_translation,c.part_of_speech,c.content)
        returning w.id
      `);
      if (!isDeepStrictEqual(before, await fingerprint())) throw new Error("Protected data changed; transaction rolled back.");
      const finalLevels = await tx.execute<{ word: string; level: string }>(sql`select word,level from words`);
      if (finalLevels.rows.some(row => expectedLevels.get(row.word) !== row.level)) throw new Error("Released CEFR distribution differs.");
      const distribution = await tx.execute(sql`select level,count(*)::int as total,count(example_translation)::int as translated from words group by level order by level`);
      return { total: rows.length, reviewed: payload.length, updated: updated.rows.length, integrityPreserved: true, distribution: distribution.rows };
    });
    console.info(JSON.stringify(result));
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  // Avoid printing SQL parameters, URLs or server connection details.
  const trusted = ["Unexpected database.", "Catalog identities or original records differ.", "Protected data changed; transaction rolled back."];
  console.error(trusted.includes(error?.message) ? error.message : "Curated catalog synchronization failed.");
  process.exitCode = 1;
});
