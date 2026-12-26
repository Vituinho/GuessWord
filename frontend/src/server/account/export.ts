import "server-only";
import { asc, eq, getTableColumns } from "drizzle-orm";
import { withDbTransaction } from "@/server/db";
import {
  recoveryCodes, sessions, studyAttempts, userLevelProgress, users, userWordProgress, vocabularyListItems, vocabularyLists, words,
} from "@/server/db/schema";

/** Everything kept about one person, except the hashes of the password and recovery codes, and the session tokens. */
export async function exportAccount(userId: string) {
  return withDbTransaction(async tx => {
    const [account] = await tx.select({
      name: users.name, email: users.email, emailVerified: users.emailVerified, dailyGoal: users.dailyGoal,
      createdAt: users.createdAt, updatedAt: users.updatedAt,
    }).from(users).where(eq(users.id, userId));
    const { userId: _progressOwner, ...progress } = getTableColumns(userWordProgress);
    void _progressOwner;
    return {
      format: "guessword-conta-v2", exportedAt: new Date(), account,
      sessions: await tx.select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, ipAddress: sessions.ipAddress, userAgent: sessions.userAgent })
        .from(sessions).where(eq(sessions.userId, userId)).orderBy(asc(sessions.createdAt)),
      recoveryCodes: await tx.select({ createdAt: recoveryCodes.createdAt }).from(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
      levels: await tx.select({ level: userLevelProgress.level, unlockedAt: userLevelProgress.unlockedAt, completedAt: userLevelProgress.completedAt })
        .from(userLevelProgress).where(eq(userLevelProgress.userId, userId)).orderBy(asc(userLevelProgress.level)),
      words: await tx.select({ word: words.word, ...progress }).from(userWordProgress)
        .innerJoin(words, eq(words.id, userWordProgress.wordId)).where(eq(userWordProgress.userId, userId)).orderBy(asc(words.id)),
      answers: await tx.select({
        word: words.word, answer: studyAttempts.answer, correct: studyAttempts.correct, timedOut: studyAttempts.timedOut,
        mode: studyAttempts.mode, secondsSpent: studyAttempts.secondsSpent, createdAt: studyAttempts.createdAt,
      }).from(studyAttempts).innerJoin(words, eq(words.id, studyAttempts.wordId))
        .where(eq(studyAttempts.userId, userId)).orderBy(asc(studyAttempts.createdAt)),
      lists: await tx.select({ id: vocabularyLists.id, name: vocabularyLists.name, description: vocabularyLists.description, createdAt: vocabularyLists.createdAt })
        .from(vocabularyLists).where(eq(vocabularyLists.userId, userId)).orderBy(asc(vocabularyLists.createdAt)),
      listWords: await tx.select({ listId: vocabularyListItems.listId, word: words.word, addedAt: vocabularyListItems.addedAt })
        .from(vocabularyListItems).innerJoin(vocabularyLists, eq(vocabularyLists.id, vocabularyListItems.listId))
        .innerJoin(words, eq(words.id, vocabularyListItems.wordId)).where(eq(vocabularyLists.userId, userId)).orderBy(asc(vocabularyListItems.addedAt)),
    };
  }, { accessMode: "read only", isolationLevel: "repeatable read" });
}
