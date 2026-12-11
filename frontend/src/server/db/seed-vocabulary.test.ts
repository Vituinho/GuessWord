import { expect, it } from "vitest";
import { officialCatalog, planCatalog, prepareOfficialCatalog } from "./seed-vocabulary";

it("plans publication from the 600 curated entries, with historical source rows kept as provenance", () => {
  const entries = prepareOfficialCatalog();
  const empty = planCatalog(entries, []);
  expect(empty.inserts).toHaveLength(600);
  expect(empty.updates).toHaveLength(0);
  expect(new Set(empty.inserts).size).toBe(600);
  expect(officialCatalog.find(row => row.word === "bread")?.level).toBe("A1");
  expect(entries.find(row => row.word_key === "bread")).toMatchObject({
    level: "A1", source_record: { level: "A2" }, example_translation: expect.any(String),
  });
});

it("plans only changed lexical fields and skips identical rows", () => {
  const entries = prepareOfficialCatalog();
  const stored = entries.map((entry, id) => ({ id, ...entry }));
  const bread = stored.find(row => row.word_key === "bread")!;
  const changed = stored.map(row => row === bread ? { ...row, level: "A2", definition_pt: "Pão" } : row);
  expect(planCatalog(entries, changed)).toMatchObject({
    inserts: [],
    updates: [{ word: "bread", fields: ["level", "definition_pt"], level: { from: "A2", to: "A1" } }],
    unchanged: 599,
  });
  expect(planCatalog(entries, stored)).toEqual({ inserts: [], updates: [], unchanged: 600, changed: [] });
  expect(() => planCatalog(entries, [{ ...bread, word: "changed" }])).toThrow(/identity/);
  expect(() => planCatalog(entries, [{ ...bread, source_record: {} }])).toThrow(/original record/);
});
