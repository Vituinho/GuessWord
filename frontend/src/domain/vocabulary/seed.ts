import { CEFR_LEVELS, type CefrLevel } from "./levels";

export type LegacyVocabularyRecord = {
  word: string;
  definition: string;
  definition_pt?: string | null;
  example: string;
  example_translation?: string | null;
  level: string;
  part_of_speech?: string | null;
  phonetic?: string | null;
  audio_url?: string | null;
  metadata?: Record<string, unknown> | null;
};

export function normalizeWordKey(word: string): string {
  return word.trim().toLocaleLowerCase("en-US");
}

export function prepareVocabularySeed(records: LegacyVocabularyRecord[]) {
  const seenKeys = new Set<string>();

  return records.map((record) => {
    const word = record.word?.trim();
    const wordKey = word ? normalizeWordKey(word) : "";

    if (!word || !record.definition?.trim() || !record.example?.trim()) {
      throw new Error("Vocabulary entries require a word, an English definition, and an example.");
    }

    if (!CEFR_LEVELS.includes(record.level as CefrLevel)) {
      throw new Error(`Unsupported CEFR level for '${word}': ${record.level}`);
    }

    if (seenKeys.has(wordKey)) {
      throw new Error(`Duplicate vocabulary word after normalization: '${word}'.`);
    }

    seenKeys.add(wordKey);

    return {
      word,
      wordKey,
      level: record.level as CefrLevel,
      definition: record.definition,
      definitionPt: record.definition_pt ?? null,
      example: record.example,
      exampleTranslation: record.example_translation ?? null,
      partOfSpeech: record.part_of_speech ?? null,
      phonetic: record.phonetic ?? null,
      audioUrl: record.audio_url ?? null,
      metadata: record.metadata ?? null,
      sourceRecord: record,
    };
  });
}
