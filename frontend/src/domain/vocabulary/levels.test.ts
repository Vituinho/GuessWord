import { describe, expect, it } from "vitest";
import {
  canAdvanceLevel,
  getCurrentLevel,
  getKnownWordsRequired,
  nextCefrLevel,
} from "./levels";

describe("level progression policy", () => {
  it("calculates the 80% threshold from the actual catalog size", () => {
    expect(getKnownWordsRequired(100)).toBe(80);
    expect(getKnownWordsRequired(11)).toBe(9);
    expect(canAdvanceLevel(8, 11)).toBe(false);
    expect(canAdvanceLevel(9, 11)).toBe(true);
  });

  it("does not unlock a level with an empty catalog", () => {
    expect(getKnownWordsRequired(0)).toBeNull();
    expect(canAdvanceLevel(0, 0)).toBe(false);
  });

  it("keeps a completed level released after later errors", () => {
    const completedLevels = new Set(["A1"] as const);
    expect(getCurrentLevel(completedLevels)).toBe("A2");
    expect(nextCefrLevel("A1")).toBe("A2");
  });
});
