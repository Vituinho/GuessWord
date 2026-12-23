import { expect, it } from "vitest";
import { loadEditorialCatalog } from "./editorial-catalog";
import { planCatalog, prepareOfficialCatalog } from "./seed-vocabulary";

it("plans 400 inserts and preserves legacy source identity through reclassification and spelling changes", () => {
  const { entries, counts, estimates, reclassified } = loadEditorialCatalog();
  const current = prepareOfficialCatalog().map((row, index) => ({ ...row, id: index + 1 }));
  const plan = planCatalog(entries, current);
  expect(plan.inserts).toHaveLength(400);
  expect(plan.updates).toHaveLength(600);
  expect(plan.updates.find(row => row.word === "columns")?.fields).toContain("word");
  expect(entries.find(row => row.word_key === "columns")).toMatchObject({
    word: "column",
    content: { historicalHeadword: "columns", historicalLevel: "B2" },
  });
  expect({ counts, estimates, reclassified }).toEqual({
    counts: { A1: 254, A2: 183, B1: 167, B2: 166, C1: 135, C2: 95 },
    estimates: 167,
    reclassified: 313,
  });
  expect(entries.filter(row => !row.example_translation)).toEqual([]);
  expect(planCatalog(entries, entries.map((row, index) => ({ ...row, id: index + 1 }))).changed).toEqual([]);
});
