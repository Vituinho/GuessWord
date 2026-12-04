import { describe, expect, it } from "vitest";
import vocabulary from "@/lib/vocabulary-data.json";
import { prepareVocabularySeed, type LegacyVocabularyRecord } from "./seed";

describe("legacy vocabulary import preparation", () => {
  it("preserves all 600 original catalog records and their source data", () => {
    const prepared = prepareVocabularySeed(vocabulary as LegacyVocabularyRecord[]);
    expect(prepared).toHaveLength(600);
    expect(prepared.map((record) => record.word)).toEqual(vocabulary.map((record) => record.word));
    expect(prepared[0]?.sourceRecord).toEqual(vocabulary[0]);
    expect(new Set(prepared.map((record) => record.level))).toEqual(new Set(["A1", "A2", "B1", "B2", "C1", "C2"]));
  });

  it("rejects duplicate normalized words instead of silently losing a source record", () => {
    const base: LegacyVocabularyRecord = {
      word: "apple",
      definition: "A fruit.",
      example: "I ate an apple.",
      level: "A1",
    };
    expect(() => prepareVocabularySeed([base, { ...base, word: " APPLE " }])).toThrow(/Duplicate vocabulary word/);
  });

  it("rejects entries that are missing required original content", () => {
    expect(() => prepareVocabularySeed([{
      word: "missing-example",
      definition: "A test entry.",
      example: "",
      level: "A1",
    }])).toThrow(/require a word/);
  });
});
