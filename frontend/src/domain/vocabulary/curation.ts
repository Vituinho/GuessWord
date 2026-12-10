import { normalizeWordKey, prepareVocabularySeed, type LegacyVocabularyRecord } from "./seed";

const parts = new Set(["noun", "verb", "adjective", "adverb", "determiner", "preposition", "conjunction", "pronoun", "interjection"]);
const ipa = /^\/[^/\r\n]+\/$/u;
type Source = { field: string; source: string; url: string; rights: "reference-only"; accessed: string };
export type LexicalContent = {
  phonetic_us?: string; phonetic_uk?: string;
  synonyms?: string[]; antonyms?: string[]; collocations?: string[];
  sources?: Source[];
};
export type CuratedRecord = LegacyVocabularyRecord & {
  review: { status: "reviewed" | "pending"; confidence: "medium" | "unverified"; cefr: "retained-needs-confirmation" | "corroborated-reclassification" };
  lexical?: LexicalContent;
};

export function assertCuratedCatalog(original: LegacyVocabularyRecord[], candidate: CuratedRecord[]) {
  prepareVocabularySeed(original);
  prepareVocabularySeed(candidate);
  if (candidate.length !== original.length) throw new Error("Curated catalog must preserve all entries.");
  const originals = new Map(original.map(row => [normalizeWordKey(row.word), row]));
  for (const row of candidate) {
    const source = originals.get(normalizeWordKey(row.word));
    if (!source || source.word !== row.word) {
      throw new Error(`Unapproved lexical identity or level change: ${row.word}.`);
    }
    if (!row.definition_pt?.trim() || !row.part_of_speech || !parts.has(row.part_of_speech)) {
      throw new Error(`Invalid definition or grammatical class: ${row.word}.`);
    }
    const moved = source.level !== row.level;
    if (moved ? (row.review.cefr !== "corroborated-reclassification" || !row.lexical?.sources?.some(item =>
      item.field === "level" && item.rights === "reference-only" && item.url.startsWith("https://"))) : row.review.cefr !== "retained-needs-confirmation") {
      throw new Error(`Unapproved CEFR status: ${row.word}.`);
    }
    if (row.review.status === "pending") {
      const { review, ...unchanged } = row;
      if (review.confidence !== "unverified" || JSON.stringify(unchanged) !== JSON.stringify(source)) {
        throw new Error(`Pending record must preserve its source: ${row.word}.`);
      }
      continue;
    }
    if (row.review.status !== "reviewed" || row.review.confidence !== "medium" || !row.example_translation?.trim()) {
      throw new Error(`Reviewed row lacks a translation or valid status: ${row.word}.`);
    }
    for (const field of ["phonetic_us", "phonetic_uk"] as const) {
      const value = row.lexical?.[field];
      if (value && (!ipa.test(value) || !row.lexical?.sources?.some(item => item.field === field && item.rights === "reference-only" && item.url.startsWith("https://")))) {
        throw new Error(`Unverified IPA: ${row.word}.`);
      }
    }
    for (const list of [row.lexical?.synonyms, row.lexical?.antonyms, row.lexical?.collocations]) {
      if (list && (!Array.isArray(list) || list.some(term => typeof term !== "string" || !term.trim()) ||
        new Set(list.map(term => term.trim().toLowerCase())).size !== list.length)) throw new Error(`Invalid lexical list: ${row.word}.`);
    }
    if (row.audio_url && new URL(row.audio_url).protocol !== "https:") throw new Error(`Invalid audio URL: ${row.word}.`);
  }
}
