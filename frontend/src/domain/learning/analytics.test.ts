import { expect, it } from "vitest";
import { levelCoverage, parseProgressQuery, summarizeAttempts } from "./analytics";
import { isKnown } from "./policy";
import { paginate } from "@/domain/vocabulary/library";

it("counts recorded attempts, correct and incorrect answers and leaves an empty rate undefined", () => {
  expect(summarizeAttempts(5, 3)).toEqual({ attempts: 5, correct: 3, errors: 2, accuracy: .6 });
  expect(summarizeAttempts(0, 0)).toEqual({ attempts: 0, correct: 0, errors: 0, accuracy: null });
});

it("uses the existing known threshold and the same advancement target", () => {
  expect([0, 1, 2, 3].filter(isKnown)).toHaveLength(2);
  expect(levelCoverage("A1", 68, 100)).toEqual({ coverage: .68, target: 80, remaining: 12, next: "A2" });
  expect(levelCoverage("C2", 80, 100)).toMatchObject({ next: null, remaining: 0 });
  expect(levelCoverage("B1", 0, 0)).toMatchObject({ coverage: 0, target: null, remaining: null });
});

it("accepts only supported periods and history filters and paginates with lookahead", () => {
  for (const period of ["7", "30", "90", "all"]) expect(parseProgressQuery({ period }).period).toBe(period);
  expect(parseProgressQuery({ period: ["7"], mode: "unknown", offset: "-1" })).toMatchObject({ period: "30", offset: 0, filters: { mode: undefined } });
  expect(parseProgressQuery({ level: "A1", result: "timed_out", mode: "review", search: " test ", order: "asc", offset: "20" }))
    .toEqual({ period: "30", offset: 20, order: "asc", filters: { level: "A1", result: "timed_out", mode: "review", search: "test" } });
  expect(paginate([1, 2, 3], { offset: 20, limit: 2 })).toEqual({ items: [1, 2], nextOffset: 22 });
  expect(paginate([], { offset: 0, limit: 2 })).toEqual({ items: [], nextOffset: null });
});
