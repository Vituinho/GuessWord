import { expect, it } from "vitest";
import original from "@/lib/vocabulary-data.json";
import candidate from "@/lib/vocabulary-data-v2.json";
import { assertCuratedCatalog, type CuratedRecord } from "./curation";

const rows = candidate as CuratedRecord[];

it("preserves the 600 lexical identities and validates the staged bilingual data", () => {
  expect(rows).toHaveLength(600);
  expect(() => assertCuratedCatalog(original, rows)).not.toThrow();
  expect(rows.every(row => row.review.status === "reviewed" && row.example_translation?.trim())).toBe(true);
  expect(rows.find(row => row.word === "glass")).toMatchObject({ definition_pt: expect.stringContaining("Copo") });
});

it("rejects identity drift, fabricated pending improvements and IPA without evidence", () => {
  const changed = structuredClone(rows);
  changed[0].word += " changed";
  expect(() => assertCuratedCatalog(original, changed)).toThrow(/identity/);
  const pending = structuredClone(rows);
  pending[0].review = { status: "pending", confidence: "unverified", cefr: "retained-needs-confirmation" };
  expect(() => assertCuratedCatalog(original, pending)).toThrow(/Pending/);
  const ipa = structuredClone(rows);
  ipa[0].lexical!.sources = [];
  expect(() => assertCuratedCatalog(original, ipa)).toThrow(/IPA/);
});
