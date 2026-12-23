import batch01 from "../../../data/vocabulary-expansion/batch-01.json";
import batch02 from "../../../data/vocabulary-expansion/batch-02.json";
import { classificationSources, validateExpansion } from "@/domain/vocabulary/expansion";
import { normalizeWordKey } from "@/domain/vocabulary/seed";
import { officialCatalog, prepareOfficialCatalog, type CatalogEntry } from "./seed-vocabulary";

export function prepareExpansionPreview(requireComplete = false) {
  const batches = [batch01, batch02];
  const original = prepareOfficialCatalog();
  const { entries, counts, total } = validateExpansion(officialCatalog, batches, requireComplete);
  const newEntries: CatalogEntry[] = entries.map(row => {
    const classification = row.classification.confidence === "source-listed"
      ? { ...row.classification, ...classificationSources[row.classification.source] }
      : row.classification;
    return {
      word_key: normalizeWordKey(row.word),
      word: row.word,
      level: row.level,
      definition: row.definition,
      definition_pt: row.definition_pt,
      example: row.example,
      example_translation: null,
      part_of_speech: row.part_of_speech,
      content: { classification, authorship: "guessword-editorial", translation: "original-pt-BR" },
      source_record: { ...row, classification },
    };
  });
  return { entries: [...original, ...newEntries], counts, total, batchCounts: batches.map(batch => batch.length) };
}

