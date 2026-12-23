import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { CEFR_LEVELS, type CefrLevel } from "@/domain/vocabulary/levels";
import { normalizeWordKey } from "@/domain/vocabulary/seed";
import { prepareOfficialCatalog, type CatalogEntry } from "./seed-vocabulary";

const text = z.string().trim().min(1);
const level = z.enum(CEFR_LEVELS);
const attribution = z.object({ attribution: text, license: text, source_id: text, url: text });
const record = z.object({
  word: text,
  word_key: text,
  headword: text,
  level,
  stored_level: level.optional(),
  pos: text,
  definition: text,
  meaning_pt_br: text,
  example: text,
  status: z.literal("approved"),
  cohort: text,
  classification: z.object({
    source: text,
    confidence: z.enum(["source-listed", "estimated-medium"]),
    rationale: text.optional(),
  }).passthrough(),
  attribution,
  content_attribution: attribution.optional(),
  content_sources: z.record(z.string(), z.string()).optional(),
}).passthrough();

export const editorialVersion = "guessword-editorial-1000";
const expectedHash = "375b94962f8107f982466a9532d4aa168339182c3c45717329ba9b3251d72e37";

// Portuguese translations of the examples added after the 600 published entries. They are kept
// apart from the approved file, whose checksum records the reviewed editorial round.
const translationsPath = "data/vocabulary-expansion/editorial/1000/example-translations.json";

export function loadEditorialCatalog() {
  const file = readFileSync("data/vocabulary-expansion/editorial/1000/approved.jsonl", "utf8").replaceAll("\r\n", "\n");
  if (createHash("sha256").update(file).digest("hex") !== expectedHash) {
    throw new Error("Editorial catalog checksum differs.");
  }
  const approved = file.trim().split("\n").map(line => record.parse(JSON.parse(line)));
  const translationFile = readFileSync(translationsPath, "utf8").replaceAll("\r\n", "\n");
  const translations = z.record(z.string(), text).parse(JSON.parse(translationFile));
  const legacy = new Map(prepareOfficialCatalog().map(entry => [entry.word_key, entry]));
  const keys = new Set<string>();
  const headwords = new Set<string>();
  const counts = Object.fromEntries(CEFR_LEVELS.map(value => [value, 0])) as Record<CefrLevel, number>;
  let estimates = 0;
  let reclassified = 0;
  const entries: CatalogEntry[] = approved.map(row => {
    const headword = normalizeWordKey(row.headword);
    const old = legacy.get(row.word_key);
    const estimated = row.classification.confidence === "estimated-medium";
    if (keys.has(row.word_key) || headwords.has(headword) ||
        normalizeWordKey(row.word) !== row.word_key ||
        Boolean(old) !== (row.cohort === "published-legacy") ||
        (old && (old.word !== row.word || old.level !== row.stored_level)) ||
        (estimated && !row.classification.rationale)) {
      throw new Error("Invalid editorial identity or provenance.");
    }
    keys.add(row.word_key);
    headwords.add(headword);
    counts[row.level]++;
    estimates += Number(estimated);
    reclassified += Number(Boolean(old) && old?.level !== row.level);
    return {
      word: row.headword,
      word_key: row.word_key,
      level: row.level,
      definition: row.definition,
      definition_pt: row.meaning_pt_br,
      example: row.example,
      example_translation: old?.example_translation ?? translations[row.word_key] ?? null,
      part_of_speech: row.pos,
      source_record: old?.source_record ?? row,
      content: {
        ...old?.content,
        catalogVersion: editorialVersion,
        cohort: row.cohort,
        editorialStatus: row.status,
        ...(row.stored_level && { historicalLevel: row.stored_level }),
        ...(row.headword !== row.word && { historicalHeadword: row.word }),
        classification: { ...row.classification, level: row.level, estimated, attribution: row.attribution },
        ...(row.content_attribution && { contentAttribution: row.content_attribution }),
        ...(row.content_sources && { contentSources: row.content_sources }),
      },
    };
  });
  if (entries.length !== 1000 || estimates !== 167 || reclassified !== 313 ||
      Object.values(counts).join(",") !== "254,183,167,166,135,95" ||
      [...legacy.keys()].some(k => !keys.has(k)) ||
      entries.some(entry => !entry.example_translation) ||
      Object.keys(translations).some(key => !keys.has(key) || legacy.has(key))) {
    throw new Error("Unexpected editorial catalog totals.");
  }
  return { entries, counts, estimates, reclassified, hash: createHash("sha256").update(file + translationFile).digest("hex") };
}
