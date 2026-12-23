import { describe, expect, it } from "vitest";
import batch from "../../../data/vocabulary-expansion/batch-01.json";
import batch02 from "../../../data/vocabulary-expansion/batch-02.json";
import curated from "@/lib/vocabulary-data-v2.json";
import { CEFR_LEVELS } from "./levels";
import { classificationSources, validateExpansion, WORDS_PER_LEVEL } from "./expansion";

describe("vocabulary expansion", () => {
  it("adds a sourced batch without changing any of the 600 published words", () => {
    const result = validateExpansion(curated, [batch], false);
    expect(curated).toHaveLength(600);
    expect(result.total).toBe(660);
    expect(result.counts).toEqual({ A1: 115, A2: 109, B1: 107, B2: 109, C1: 110, C2: 110 });
    for (const record of result.entries) {
      expect(record.classification.confidence).toBe("source-listed");
      if (record.classification.confidence !== "source-listed") throw Error("Expected a source-listed entry");
      expect(classificationSources[record.classification.source].rights).toBeTruthy();
    }
  });

  it("rejects shipping an incomplete catalog", () => {
    const batches = [batch, batch02];
    expect(validateExpansion(curated, batches, false).counts).toEqual({
      A1: 120, A2: 114, B1: 112, B2: 114, C1: 115, C2: 115,
    });
    expect(() => validateExpansion(curated, batches, true)).toThrow("Expected 2000 entries per level");
    const fullBaseline = CEFR_LEVELS.flatMap(level =>
      Array.from({ length: WORDS_PER_LEVEL }, (_, i) => ({ word: `${level}-fixture-${i}`, level })),
    );
    expect(validateExpansion(fullBaseline, [], true).total).toBe(12_000);
  });

  it("rejects a repeated headword across levels regardless of case", () => {
    expect(() => validateExpansion([{ word: "ANSWER", level: "B1" }], [batch], false)).toThrow("Duplicate vocabulary entry");
  });

  it.each(["definition_pt", "part_of_speech", "example"] as const)("rejects missing %s", key => {
    expect(() => validateExpansion([], [[{ ...batch[0], [key]: "" }]], false)).toThrow();
  });

  it("rejects invalid levels and misleading source labels", () => {
    expect(() => validateExpansion([], [[{ ...batch[0], level: "D1" }]], false)).toThrow();
    expect(() => validateExpansion([], [[{ ...batch[0], level: "B2" }]], false)).toThrow("Inconsistent CEFR");
    expect(() => validateExpansion([], [[{
      ...batch[0], classification: { source: "octanove-1.0", level: "A1", confidence: "source-listed" },
    }]], false)).toThrow("Inconsistent CEFR");
    expect(() => validateExpansion([], [[{
      ...batch[0], classification: { source: "guessword-editorial", level: "A1", confidence: "estimated-medium" },
    }]], false)).toThrow();
  });
});

