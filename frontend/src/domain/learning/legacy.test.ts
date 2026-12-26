import { describe, expect, it } from "vitest";
import storage from "../../../e2e/support/legacy-storage.json";
import {
  legacyFile, mergeLegacyWord, parseLegacyWords, readLegacyFile, readLegacyProfiles, type StoredProgress,
} from "./legacy";

// The storage was produced by the code of the first version (commit 4f6bc7d).
const entries = Object.entries(storage);
const client = storage["guessword-client-id"];
const stateKey = `guessword-study-state-v1-${client}`;
const now = new Date("2026-06-25T12:00:00Z");
const word = { attempts: 3, correctAttempts: 2, incorrectAttempts: 1, streakCorrect: 2, intervalDays: 3, easeFactor: 2.7, learned: true,
  lastAnsweredAt: "2026-06-22T15:00:00.000Z", nextReviewAt: "2026-06-25T15:00:00.000Z" };
const parsed = (value: unknown) => parseLegacyWords({ "7": value } as Record<string, unknown>, now);

describe("progress found in the browser", () => {
  it("reads the state written by the first version", () => {
    const { profiles: [profile], unreadable } = readLegacyProfiles(entries);
    expect(unreadable).toEqual([]);
    expect(profile).toMatchObject({ name: "Pessoa Fictícia", attempts: 18, correct: 13, bestStreak: 4, recentAnswers: 18 });
    const { words, invalid, unknown } = parseLegacyWords(profile.wordProgress, now);
    expect([words.size, invalid, unknown]).toEqual([8, 0, 0]);
    expect(words.get(4)).toMatchObject({ correct: 3, incorrect: 1, consecutiveCorrect: 1 });
    expect(words.get(600)?.lastAnsweredAt?.toISOString()).toMatch(/^2026-06-20T/);
  });

  it("recovers the copy when signing out and reloading emptied the state", () => {
    const empty = { clientId: client, wordProgress: {}, history: [], xp: 0, level: 1, currentStreak: 0, bestStreak: 0, totalAttempts: 0, correctAttempts: 0 };
    const { profiles } = readLegacyProfiles(entries.map(([key, value]) => [key, key === stateKey ? JSON.stringify(empty) : value]));
    expect(Object.keys(profiles[0].wordProgress)).toHaveLength(8);
    expect(profiles[0].attempts).toBeGreaterThan(8);
  });

  it("finds nothing in a new browser or in an empty state", () => {
    expect(readLegacyProfiles([]).profiles).toEqual([]);
    expect(readLegacyProfiles([["guessword-lang", "pt"], [stateKey, '{"wordProgress":{},"history":[]}']]).profiles).toEqual([]);
  });

  it("separates profiles and reports damaged entries", () => {
    const { profiles, unreadable } = readLegacyProfiles([...entries,
      ["guessword-study-state-v1-other", JSON.stringify({ wordProgress: { "9": word }, totalAttempts: 3 })],
      ["guessword-study-state-v1-broken", '{"wordProgress":']]);
    expect(profiles.map(profile => profile.name)).toEqual(["Pessoa Fictícia", null]);
    expect(unreadable).toHaveLength(1);
  });
});

describe("file", () => {
  it("round-trips without the token, the e-mail or the old identifier", () => {
    const { profiles } = readLegacyProfiles(entries);
    const text = legacyFile(profiles, ["{broken"], now);
    expect(text).not.toMatch(/token-ficticio|pessoa@example\.com|Pessoa/);
    expect(text).not.toContain(client);
    const [again] = readLegacyFile(text)!;
    expect(again.wordProgress).toEqual(profiles[0].wordProgress);
    expect([again.xp, again.recentAnswers]).toEqual([profiles[0].xp, profiles[0].recentAnswers]);
  });

  it("accepts a state copied from the browser and refuses anything else", () => {
    expect(readLegacyFile(storage[stateKey as keyof typeof storage])).toHaveLength(1);
    for (const text of ["", "[]", "null", "{}", "not json", '{"format":"guessword-conta-v2","words":[]}']) expect(readLegacyFile(text)).toBeNull();
    expect(readLegacyFile('{"format":"guessword-progresso-v1","profiles":[null,{"snapshots":[1]},{}]}')).toEqual([]);
  });
});

describe("words", () => {
  it("separates damaged records from words outside the original catalog", () => {
    const result = parseLegacyWords({ "1": word, "601": word, "0": word, abc: word, "01": word, "5": { ...word, correctAttempts: -1 },
      "6": null, "8": { ...word, incorrectAttempts: "1" }, "9": { ...word, correctAttempts: 0, incorrectAttempts: 0 } }, now);
    expect([...result.words.keys()]).toEqual([1]);
    expect(result).toMatchObject({ invalid: 6, unknown: 1 });
  });

  it("brings values back to what the application accepts", () => {
    const { words } = parsed({ ...word, attempts: 99, streakCorrect: 50, easeFactor: 9, intervalDays: 400, lastAnsweredAt: "2999-01-01T00:00:00Z", nextReviewAt: "2999-01-01T00:00:00Z" });
    const result = words.get(7)!;
    expect(result).toMatchObject({ correct: 2, incorrect: 1, consecutiveCorrect: 2, easeFactor: 3.2, intervalDays: 30, lastAnsweredAt: now });
    expect(result.nextReviewAt.getTime() - now.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
    expect(parsed({ ...word, easeFactor: null, streakCorrect: "x", lastAnsweredAt: "?", nextReviewAt: null }).words.get(7))
      .toMatchObject({ easeFactor: 2.5, consecutiveCorrect: 0, lastAnsweredAt: null, nextReviewAt: now });
  });
});

describe("merge", () => {
  const legacy = parsed(word).words.get(7)!;
  const none = { attempts: 0, correct: 0 };
  const stored = (values: Partial<StoredProgress>): StoredProgress => ({ attempts: 0, correct: 0, consecutiveCorrect: 0, easeFactor: 2.5,
    intervalDays: 0, firstCorrectAt: null, lastCorrectAt: null, lastAnsweredAt: null, nextReviewAt: null, ...values });

  it("fills a word that is new to the account, including one only marked as favorite", () => {
    for (const before of [null, stored({})]) {
      expect(mergeLegacyWord(legacy, before, none)).toMatchObject({ attempts: 3, correct: 2, consecutiveCorrect: 2, lastCorrectAt: legacy.lastAnsweredAt });
    }
  });

  it("changes nothing when repeated, or with an older copy, and takes only a newer one", () => {
    const once = mergeLegacyWord(legacy, null, none)!;
    expect(mergeLegacyWord(legacy, once, none)).toBeNull();
    expect(mergeLegacyWord({ ...legacy, incorrect: 0 }, once, none)).toBeNull();
    expect(mergeLegacyWord({ ...legacy, correct: 4 }, once, none)).toMatchObject({ attempts: 5, correct: 4 });
  });

  it("adds to the answers given here, once, and keeps their review date", () => {
    const review = new Date("2026-12-30T00:00:00Z");
    const here = { attempts: 2, correct: 1 };
    const once = mergeLegacyWord(legacy, stored({ ...here, consecutiveCorrect: 1, nextReviewAt: review }), here)!;
    expect(once).toMatchObject({ attempts: 5, correct: 3, consecutiveCorrect: 1, nextReviewAt: review });
    expect(mergeLegacyWord(legacy, once, here)).toBeNull();
    // Answered twice more after the import.
    expect(mergeLegacyWord(legacy, { ...once, attempts: 7, correct: 5 }, { attempts: 4, correct: 3 })).toBeNull();
  });
});
