import { isDeepStrictEqual } from "node:util";
import original from "@/lib/vocabulary-data.json";
import curated from "@/lib/vocabulary-data-v2.json";
import { assertCuratedCatalog, type CuratedRecord } from "@/domain/vocabulary/curation";
import { normalizeWordKey } from "@/domain/vocabulary/seed";

const sourceRecords = new Map(original.map(row => [normalizeWordKey(row.word), row]));
export const officialCatalog = curated as CuratedRecord[];

export function prepareOfficialCatalog() {
  assertCuratedCatalog(original, officialCatalog);
  if (officialCatalog.length !== 600 || officialCatalog.some(row => row.review.status !== "reviewed")) {
    throw new Error("The official catalog must contain 600 reviewed words.");
  }
  return officialCatalog.map(row => {
    const word_key = normalizeWordKey(row.word);
    return {
      word_key,
      word: row.word,
      level: row.level,
      definition: row.definition,
      definition_pt: row.definition_pt ?? null,
      example: row.example,
      example_translation: row.example_translation ?? null,
      part_of_speech: row.part_of_speech ?? null,
      content: { ...row.lexical, review: row.review, authorship: "guessword-editorial", translation: "original-pt-BR" },
      source_record: sourceRecords.get(word_key)!,
    };
  });
}

type OfficialEntry = ReturnType<typeof prepareOfficialCatalog>[number];
export type CatalogEntry = Omit<OfficialEntry, "content" | "source_record"> & {
  content: Record<string, unknown>;
  source_record: Record<string, unknown>;
};
type LexicalField = keyof Omit<CatalogEntry, "word_key" | "source_record">;
const lexicalFields: LexicalField[] = [
  "word", "level", "definition", "definition_pt", "example", "example_translation", "part_of_speech", "content",
];

export type StoredEntry = Omit<CatalogEntry, "content" | "source_record"> & {
  id: number;
  content: unknown;
  source_record: unknown;
};

export function planCatalog(entries: CatalogEntry[], rows: StoredEntry[]) {
  const official = new Map(entries.map(row => [row.word_key, row]));
  const saved = new Map(rows.map(row => [row.word_key, row]));
  if (saved.size !== rows.length || rows.some(row => {
    const entry = official.get(row.word_key);
    return !entry || (row.word !== entry.word && row.word !== entry.content.historicalHeadword) ||
      !isDeepStrictEqual(row.source_record, entry.source_record);
  })) {
    throw new Error("Unexpected lexical identity or original record.");
  }

  const inserts: string[] = [];
  const updates: { word: string; fields: LexicalField[]; level?: { from: string; to: string } }[] = [];
  const changed: CatalogEntry[] = [];
  for (const entry of entries) {
    const row = saved.get(entry.word_key);
    if (!row) {
      inserts.push(entry.word_key);
      changed.push(entry);
      continue;
    }
    const fields = lexicalFields.filter(field => !isDeepStrictEqual(row[field], entry[field]));
    if (fields.length) {
      updates.push({
        word: entry.word_key,
        fields,
        ...(fields.includes("level") ? { level: { from: row.level, to: entry.level } } : {}),
      });
      changed.push(entry);
    }
  }
  return { inserts, updates, unchanged: entries.length - changed.length, changed };
}
