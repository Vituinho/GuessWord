import { describe, expect, it } from "vitest";
import {
  createPublicChallenge,
  createSecondLetterHint,
  isAnswerCorrect,
  isKnown, learningLabel,
  MASTERY_MIN_HISTORY_DAYS,
  nextConsecutiveCorrect,
  STUDY_TIMER_SECONDS,
  updateReviewSchedule,
} from "./policy";

const epoch = new Date("2026-01-01T00:00:00.000Z");

describe("learning policy", () => {
  it("requires two uninterrupted correct answers to mark known", () => {
    expect(nextConsecutiveCorrect(0, true)).toBe(1);
    expect(isKnown(1)).toBe(false);
    expect(nextConsecutiveCorrect(1, true)).toBe(2);
    expect(isKnown(2)).toBe(true);
    expect(nextConsecutiveCorrect(8, false)).toBe(0);
    expect(isKnown(nextConsecutiveCorrect(2, false))).toBe(false);
  });

  it("keeps classification reversible even after many correct answers", () => {
    const label = (streak: number, errors: number) => learningLabel({
      known: isKnown(streak), incorrectAttempts: errors, attempts: streak + errors,
    });
    expect(label(0, 0)).toBe("Ainda não estudada");
    expect(label(1, 0)).toBe("Em estudo");
    expect(label(200, 0)).toBe("Conhecida");
    expect(label(0, 1)).toBe("Perdida");
    expect(label(1, 1)).toBe("Perdida");
    expect(label(2, 1)).toBe("Conhecida");
  });

  it("normalizes case and accents when comparing typed answers", () => {
    expect(isAnswerCorrect(" CAFÉ ", "cafe")).toBe(true);
    expect(isAnswerCorrect("books", "book")).toBe(false);
  });

  it("schedules a short retry after an error and widens successful intervals", () => {
    const failed = updateReviewSchedule({ consecutiveCorrect: 4, intervalDays: 15, easeFactor: 2.5 }, false, epoch);
    expect(failed.consecutiveCorrect).toBe(0);
    expect(failed.nextReviewAt.toISOString()).toBe("2026-01-01T00:10:00.000Z");

    const first = updateReviewSchedule(null, true, epoch);
    const second = updateReviewSchedule(first, true, first.nextReviewAt);
    expect(first.intervalDays).toBe(1);
    expect(second.intervalDays).toBe(3);
  });

  it("shows the second letter after half the timer and uses only the first letter initially", () => {
    expect(STUDY_TIMER_SECONDS).toBe(20);
    expect(createSecondLetterHint("apple")).toEqual({ position: 1, letter: "p" });
    expect(createSecondLetterHint("a")).toBeNull();
  });

  it("never includes the answer or context in a challenge without hints", () => {
    const challenge = createPublicChallenge({
      challengeId: "id",
      mode: "typed_without_hints",
      queue: "current_level",
      level: "A1",
      startedAt: epoch,
      expiresAt: new Date(epoch.getTime() + 20_000),
      word: { word: "elephant", definitionPt: "Um grande mamífero." },
    });
    const serialized = JSON.stringify(challenge).toLowerCase();
    expect(challenge.prompt).toBeUndefined();
    expect(serialized).not.toContain("elephant");
    expect(serialized).not.toContain("mamífero");
    expect(serialized).not.toContain("definition");
  });

  it("does not expose examples or definitions before hinted submission", () => {
    const challenge = createPublicChallenge({
      challengeId: "id",
      mode: "typed_with_hints",
      queue: "current_level",
      level: "A1",
      startedAt: epoch,
      expiresAt: new Date(epoch.getTime() + 20_000),
      word: { word: "elephant", definitionPt: "Um grande mamífero." },
    });
    const serialized = JSON.stringify(challenge).toLowerCase();
    expect(serialized).not.toContain("elephant");
    expect(serialized).not.toContain("example");
    expect(serialized).toContain('"letter":"e"');
    expect(MASTERY_MIN_HISTORY_DAYS).toBe(90);
  });
});

it("swaps a Portuguese meaning that reveals the answer for an English definition that does not", () => {
  const hinted = (word: string, definitionPt: string, definition: string) => createPublicChallenge({
    challengeId: "id", mode: "typed_with_hints", queue: "current_level", level: "A1",
    startedAt: epoch, expiresAt: epoch, word: { word, definitionPt, definition },
  }).prompt;

  expect(hinted("banana", "banana", "A long curved fruit.")).toMatchObject({
    definitionPt: null, definitionEn: "A long curved fruit.",
  });
  expect(hinted("map", "mapa", "Maps show places.")?.definitionEn).toBeUndefined();
  expect(hinted("apple", "maçã", "A round fruit.")).toMatchObject({ definitionPt: "maçã" });
  expect(hinted("apple", "maçã", "A round fruit.")?.definitionEn).toBeUndefined();
});
