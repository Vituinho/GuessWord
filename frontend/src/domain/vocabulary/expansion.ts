import { z } from "zod";
import { CEFR_LEVELS } from "./levels";
import { normalizeWordKey } from "./seed";

export const WORDS_PER_LEVEL = 2000;

export const classificationSources = {
  "cefr-j-1.5": {
    name: "CEFR-J Wordlist 1.5, Yukio Tono, Tokyo University of Foreign Studies",
    url: "https://github.com/openlanguageprofiles/olp-en-cefrj",
    rights: "CEFR-J terms: citation required",
  },
  "octanove-1.0": {
    name: "Octanove Vocabulary Profile C1/C2 1.0, Octanove Labs",
    url: "https://github.com/openlanguageprofiles/olp-en-cefrj",
    rights: "CC BY-SA 4.0 (classification data)",
  },
} as const;

const text = z.string().trim().min(1);
const levelSchema = z.enum(CEFR_LEVELS);
const expansionEntry = z.object({
  word: text.regex(/^[a-z]+(?:[ '-][a-z]+)*$/),
  level: levelSchema,
  part_of_speech: z.enum(["noun", "verb", "adjective", "adverb", "determiner", "preposition", "conjunction", "pronoun", "interjection"]),
  definition: text,
  definition_pt: text,
  example: text,
  classification: z.discriminatedUnion("confidence", [
    z.object({ source: z.enum(["cefr-j-1.5", "octanove-1.0"]), level: levelSchema, confidence: z.literal("source-listed") }),
    z.object({ source: z.literal("guessword-editorial"), level: levelSchema, confidence: z.enum(["estimated-medium", "estimated-low"]), rationale: text }),
  ]),
});

export function validateExpansion(
  baseline: ReadonlyArray<{ word: string; level: string }>,
  batches: ReadonlyArray<unknown>,
  requireComplete: boolean,
) {
  const seen = new Set<string>();
  const counts = Object.fromEntries(CEFR_LEVELS.map(level => [level, 0])) as Record<(typeof CEFR_LEVELS)[number], number>;
  function add(word: string, level: (typeof CEFR_LEVELS)[number]) {
    const key = normalizeWordKey(word).normalize("NFKC");
    if (seen.has(key)) throw new Error(`Duplicate vocabulary entry: ${word}`);
    seen.add(key);
    if (++counts[level] > WORDS_PER_LEVEL) throw new Error(`Too many entries at ${level}`);
  }
  for (const row of baseline) add(row.word, levelSchema.parse(row.level));
  const entries = batches.flatMap(batch => expansionEntry.array().parse(batch));
  for (const row of entries) {
    const { level, source } = row.classification;
    if (level !== row.level || (source === "cefr-j-1.5" && level.startsWith("C")) ||
      (source === "octanove-1.0" && !level.startsWith("C"))) {
      throw new Error(`Inconsistent CEFR attribution: ${row.word}`);
    }
    if (!/[.!?]["']?$/.test(row.example) || row.example.split(/\s+/).length < 4) {
      throw new Error(`Expected a complete example sentence: ${row.word}`);
    }
    add(row.word, row.level);
  }
  if (requireComplete && CEFR_LEVELS.some(level => counts[level] !== WORDS_PER_LEVEL)) {
    throw new Error(`Expected ${WORDS_PER_LEVEL} entries per level, got ${JSON.stringify(counts)}`);
  }
  return { entries, counts, total: seen.size };
}

