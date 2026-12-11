import { expect, it } from "vitest";
import original from "@/lib/vocabulary-data.json";
import candidate from "@/lib/vocabulary-data-v2.json";
import { assertCuratedCatalog, type CuratedRecord } from "./curation";

const rows = candidate as CuratedRecord[];

it("preserves the 600 lexical identities and validates the official bilingual data", () => {
  expect(rows).toHaveLength(600);
  expect(() => assertCuratedCatalog(original, rows)).not.toThrow();
  expect(rows.every(row => row.review.status === "reviewed" && row.example_translation?.trim())).toBe(true);
  expect(rows.find(row => row.word === "glass")).toMatchObject({ definition_pt: expect.stringContaining("Copo") });
});

it("checks regional variants, corroborated level changes and sense provenance", () => {
  expect(rows.find(row => row.word === "family")?.lexical).toMatchObject({
    phonetic_us_variants: [expect.any(String)],
    phonetic_uk_variants: [expect.any(String)],
    sources: expect.arrayContaining([expect.objectContaining({ rights: "MIT", verification: "variant-reviewed" })]),
  });
  const changed = structuredClone(rows);
  const bread = changed.find(row => row.word === "bread")!;
  expect(bread.review.cefrAssessment?.sense).toMatch(/Pão/);
  expect(bread.definition_pt).toMatch(/^Pão/);
  delete bread.review.cefrAssessment;
  expect(() => assertCuratedCatalog(original, changed)).toThrow(/CEFR/);
  const invalid = structuredClone(rows);
  const family = invalid.find(row => row.word === "family")!.lexical!;
  family.phonetic_us_variants = [family.phonetic_us!];
  expect(() => assertCuratedCatalog(original, invalid)).toThrow(/IPA/);
});

it("rejects identity drift, fabricated pending improvements and IPA without evidence", () => {
  const changed = structuredClone(rows);
  changed[0].word += " changed";
  expect(() => assertCuratedCatalog(original, changed)).toThrow(/identity/);
  const pending = structuredClone(rows);
  pending[0].review = { status: "pending", confidence: "unverified", cefr: "retained-needs-confirmation" };
  expect(() => assertCuratedCatalog(original, pending)).toThrow(/Pending/);
  const ipa = structuredClone(rows);
  ipa[0].lexical!.sources = ipa[0].lexical!.sources!.filter(source => source.field === "level");
  expect(() => assertCuratedCatalog(original, ipa)).toThrow(/IPA/);
});
