import "server-only";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { isKnownWord, mergeLegacyWord, parseLegacyWords, type ImportReport } from "@/domain/learning/legacy";
import { withDbTransaction } from "@/server/db";
import { studyAttempts, userWordProgress, words } from "@/server/db/schema";
import { completeReachedLevels, lockUser } from "./service";

// Everything but the favorite mark, which may change at the same time.
const IMPORTED = [
  "attempts", "correctAttempts", "incorrectAttempts", "consecutiveCorrect", "easeFactor", "intervalDays",
  "firstCorrectAt", "lastCorrectAt", "lastAnsweredAt", "nextReviewAt", "updatedAt",
] as const;

/** With `apply` false it only reports what would change. The account row is locked, as in every answer. */
export async function importLegacyProgress(
  userId: string, wordProgress: Record<string, unknown>, apply: boolean, now = new Date(),
): Promise<ImportReport> {
  const legacy = parseLegacyWords(wordProgress, now);
  const ids = [...legacy.words.keys()];
  const report: ImportReport = {
    applied: apply, found: 0, imported: 0, present: 0, attempts: 0, correct: 0, known: 0,
    unknown: legacy.unknown, invalid: legacy.invalid,
  };
  return withDbTransaction(async tx => {
    await lockUser(tx, userId);
    if (!ids.length) return report;
    const catalog = new Set((await tx.select({ id: words.id }).from(words).where(inArray(words.id, ids))).map(row => row.id));
    const stored = new Map((await tx.select().from(userWordProgress)
      .where(and(eq(userWordProgress.userId, userId), inArray(userWordProgress.wordId, ids)))).map(row => [row.wordId, row]));
    const answered = new Map((await tx.select({
      wordId: studyAttempts.wordId, attempts: count(),
      correct: sql<number>`count(*) filter (where ${studyAttempts.correct})`.mapWith(Number),
    }).from(studyAttempts).where(and(eq(studyAttempts.userId, userId), inArray(studyAttempts.wordId, ids)))
      .groupBy(studyAttempts.wordId)).map(row => [row.wordId, row]));

    const changes: (typeof userWordProgress.$inferInsert)[] = [];
    for (const [wordId, word] of legacy.words) {
      if (!catalog.has(wordId)) { report.unknown++; continue; }
      report.found++;
      const row = stored.get(wordId);
      const before = row ? { ...row, correct: row.correctAttempts } : null;
      const merged = mergeLegacyWord(word, before, answered.get(wordId) ?? { attempts: 0, correct: 0 });
      if (!merged) { report.present++; continue; }
      report.imported++;
      report.attempts += merged.attempts - (before?.attempts ?? 0);
      report.correct += merged.correct - (before?.correct ?? 0);
      if (isKnownWord(merged)) report.known++;
      const { attempts, correct, consecutiveCorrect, easeFactor, intervalDays, firstCorrectAt, lastCorrectAt, lastAnsweredAt, nextReviewAt } = merged;
      changes.push({
        userId, wordId, attempts, correctAttempts: correct, incorrectAttempts: attempts - correct,
        consecutiveCorrect, easeFactor, intervalDays, firstCorrectAt, lastCorrectAt, lastAnsweredAt, nextReviewAt, updatedAt: now,
      });
    }
    if (!apply || !changes.length) return report;

    await tx.insert(userWordProgress).values(changes).onConflictDoUpdate({
      target: [userWordProgress.userId, userWordProgress.wordId],
      set: Object.fromEntries(IMPORTED.map(key => [key, sql.raw(`excluded."${userWordProgress[key].name}"`)])),
    });
    await completeReachedLevels(tx, userId, now);
    return report;
  });
}
