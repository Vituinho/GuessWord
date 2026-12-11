import { normalizeWordKey, prepareVocabularySeed, type LegacyVocabularyRecord } from "./seed";

const parts = new Set(["noun", "verb", "adjective", "adverb", "determiner", "preposition", "conjunction", "pronoun", "interjection"]);
const ipa = /^\/[^/\r\n]+\/$/u;
const sourceFields = ["level", "phonetic_us", "phonetic_uk"] as const;
type Source = {
  field: typeof sourceFields[number]; source: string; url: string; accessed: string;
} & ({ rights: "reference-only" } | {
  rights: "MIT"; region: "General American" | "Standard Southern British";
  verification: "dictionary-match" | "variant-reviewed";
});
export type LexicalContent = {
  phonetic_us?: string; phonetic_uk?: string;
  phonetic_us_variants?: string[]; phonetic_uk_variants?: string[];
  synonyms?: string[]; antonyms?: string[]; collocations?: string[];
  sources?: Source[];
};
export type CuratedRecord = LegacyVocabularyRecord & {
  review: {
    status: "reviewed" | "pending"; confidence: "medium" | "unverified";
    cefr: "retained-needs-confirmation" | "confirmed-retention" | "corroborated-reclassification";
    cefrAssessment?: { sense: string; reason: string; confidence: "high" };
  };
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
    const confirmed = row.review.cefr === (moved ? "corroborated-reclassification" : "confirmed-retention");
    const sources = row.lexical?.sources ?? [];
    const assessment = row.review.cefrAssessment;
    if (sources.some(item => !sourceFields.includes(item.field) || !item.source.trim() || !item.url.startsWith("https://") ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.accessed) || (item.rights !== "MIT" && item.rights !== "reference-only"))) {
      throw new Error(`Invalid provenance: ${row.word}.`);
    }
    if ((confirmed && (!assessment?.sense.trim() || !assessment.reason.trim() || assessment.confidence !== "high" ||
      !sources.some(item => item.field === "level" && item.rights === "reference-only"))) ||
      (!confirmed && (moved || row.review.cefr !== "retained-needs-confirmation" || assessment))) {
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
      const variants = row.lexical?.[`${field}_variants`];
      const evidence = sources.filter(item => item.field === field);
      const region = field === "phonetic_us" ? "General American" : "Standard Southern British";
      if ((value && (!ipa.test(value) || !evidence.some(item => item.rights === "reference-only" ||
        (item.region === region && ["dictionary-match", "variant-reviewed"].includes(item.verification))))) ||
        (variants && (!value || !Array.isArray(variants) || !variants.length ||
          variants.some(alternative => !ipa.test(alternative) || alternative === value) ||
          new Set(variants).size !== variants.length ||
          !evidence.some(item => item.rights === "MIT" && item.region === region && item.verification === "variant-reviewed")))) {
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
