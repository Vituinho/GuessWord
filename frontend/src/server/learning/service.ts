import "server-only";
import {
  and,
  asc,
  count,
  eq,
  gte,
  isNull,
  lte,
  lt,
  or,
  sql,
} from "drizzle-orm";
import {
  canAdvanceLevel,
  getCurrentLevel,
  nextCefrLevel,
  type CefrLevel,
} from "@/domain/vocabulary/levels";
import {
  createPublicChallenge,
  createSecondLetterHint,
  isKnown,
  isAnswerCorrect,
  KNOWN_AFTER_CONSECUTIVE_CORRECT,
  STUDY_TIMER_SECONDS,
  updateReviewSchedule,
  type ChallengeMode,
  type PublicChallenge,
  type StudyQueue,
} from "@/domain/learning/policy";
import { withDbTransaction } from "@/server/db";
import {
  studyAttempts,
  studySessions,
  userLevelProgress,
  userWordProgress,
  users,
  words,
} from "@/server/db/schema";
import { StudyDomainError } from "./errors";

export type AttemptFeedback = {
  attemptId: string;
  answer: string;
  correct: boolean;
  timedOut: boolean;
  word: {
    word: string;
    level: CefrLevel;
    definition: string;
    definitionPt: string | null;
    example: string;
    exampleTranslation: string | null;
    partOfSpeech: string | null;
    phonetic: string | null;
    audioUrl: string | null;
  };
  progress: {
    attempts: number;
    correctAttempts: number;
    incorrectAttempts: number;
    consecutiveCorrect: number;
    known: boolean;
    nextReviewAt: string | null;
  };
  currentLevel: CefrLevel | null;
};

export async function createStudyChallenge(
  userId: string,
  mode: ChallengeMode,
  queue: StudyQueue = "current_level",
  now = new Date(),
): Promise<PublicChallenge> {
  return withDbTransaction(async (tx) => {
    await lockUser(tx, userId);
    await ensureInitialLevel(tx, userId, now);

    const level = await findCurrentLevel(tx, userId);
    if (!level && queue === "current_level") {
      throw new StudyDomainError("all_levels_completed", 409, "Todos os níveis disponíveis foram concluídos.");
    }

    const [candidate] = await tx
      .select({
        id: words.id,
        word: words.word,
        level: words.level,
        definitionPt: words.definitionPt,
      })
      .from(words)
      .leftJoin(
        userWordProgress,
        and(
          eq(userWordProgress.userId, userId),
          eq(userWordProgress.wordId, words.id),
        ),
      )
      .where(queue === "due_reviews"
        ? and(
            eq(userWordProgress.userId, userId),
            lte(userWordProgress.nextReviewAt, now),
          )
        : and(
            eq(words.level, level!),
            or(
              isNull(userWordProgress.userId),
              lt(userWordProgress.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT),
            ),
          ))
      .orderBy(...(queue === "due_reviews"
        ? [asc(userWordProgress.nextReviewAt)]
        : [
            sql`CASE WHEN ${userWordProgress.nextReviewAt} IS NOT NULL AND ${userWordProgress.nextReviewAt} <= ${now.toISOString()}::timestamptz THEN 0 ELSE 1 END`,
            asc(sql`COALESCE(${userWordProgress.attempts}, 0)`),
            sql`RANDOM()`,
          ]))
      .limit(1);

    if (!candidate) {
      throw new StudyDomainError(
        queue === "due_reviews" ? "no_reviews_pending" : "no_words_available",
        409,
        queue === "due_reviews"
          ? "Não há revisões pendentes."
          : "Não há palavras disponíveis neste nível.",
      );
    }

    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + STUDY_TIMER_SECONDS * 1000);

    await tx.insert(studySessions).values({
      id: challengeId,
      userId,
      wordId: candidate.id,
      level: candidate.level,
      mode,
      queue,
      startedAt: now,
      expiresAt,
    });

    return createPublicChallenge({
      challengeId,
      mode,
      queue,
      level: candidate.level,
      startedAt: now,
      expiresAt,
      word: {
        word: candidate.word,
        definitionPt: candidate.definitionPt,
      },
    });
  });
}

export async function revealSecondHint(
  userId: string,
  challengeId: string,
  now = new Date(),
): Promise<{ position: number; letter: string } | null> {
  return withDbTransaction(async (tx) => {
    await lockUser(tx, userId);
    const [session] = await tx
      .select()
      .from(studySessions)
      .where(and(eq(studySessions.id, challengeId), eq(studySessions.userId, userId)))
      .for("update")
      .limit(1);

    if (!session) {
      throw new StudyDomainError("challenge_not_found", 404, "Exercício não encontrado.");
    }

    if (session.mode !== "typed_with_hints") {
      throw new StudyDomainError("hints_unavailable", 409, "Este exercício não usa dicas.");
    }

    if (session.submittedAt || now >= session.expiresAt) {
      throw new StudyDomainError("challenge_closed", 409, "O tempo deste exercício terminou.");
    }

    const secondHintAt = new Date(
      session.startedAt.getTime() + (STUDY_TIMER_SECONDS / 2) * 1000,
    );

    if (!session.secondHintAt && now < secondHintAt) {
      throw new StudyDomainError("hint_not_ready", 425, "A próxima dica ainda não está disponível.");
    }

    const [word] = await tx.select({ word: words.word })
      .from(words)
      .where(eq(words.id, session.wordId))
      .limit(1);

    if (!word) {
      throw new StudyDomainError("word_not_found", 500, "A palavra deste exercício não está disponível.");
    }

    const hint = createSecondLetterHint(word.word);
    if (!hint) {
      return null;
    }

    if (!session.secondHintAt) {
      await tx.update(studySessions)
        .set({ secondHintAt: now })
        .where(eq(studySessions.id, challengeId));
    }

    return hint;
  });
}

export async function submitStudyAnswer(
  userId: string,
  challengeId: string,
  answer: string,
  now = new Date(),
): Promise<AttemptFeedback> {
  try {
    return await recordStudyAnswer(userId, challengeId, answer, now);
  } catch (error) {
    const databaseError = error instanceof Error ? error.cause ?? error : error;
    if (!databaseError || typeof databaseError !== "object" ||
        !("code" in databaseError) || databaseError.code !== "23505" ||
        !("constraint" in databaseError) || databaseError.constraint !== "study_attempts_session_id_unique") {
      throw error;
    }
    // The failed transaction rolled back its progress update. Read the winning
    // attempt in a new transaction through the same ownership check.
    return recordStudyAnswer(userId, challengeId, answer, now);
  }
}

async function recordStudyAnswer(
  userId: string,
  challengeId: string,
  answer: string,
  now: Date,
): Promise<AttemptFeedback> {
  return withDbTransaction(async (tx) => {
    await lockUser(tx, userId);
    const [session] = await tx
      .select()
      .from(studySessions)
      .where(and(eq(studySessions.id, challengeId), eq(studySessions.userId, userId)))
      .for("update")
      .limit(1);

    if (!session) {
      throw new StudyDomainError("challenge_not_found", 404, "Exercício não encontrado.");
    }

    const [word] = await tx.select().from(words).where(eq(words.id, session.wordId)).limit(1);
    if (!word) {
      throw new StudyDomainError("word_not_found", 500, "A palavra deste exercício não está disponível.");
    }

    const [existingAttempt] = await tx
      .select()
      .from(studyAttempts)
      .where(eq(studyAttempts.sessionId, session.id))
      .limit(1);

    if (existingAttempt) {
      const [progress] = await tx.select().from(userWordProgress).where(and(
        eq(userWordProgress.userId, userId),
        eq(userWordProgress.wordId, word.id),
      )).limit(1);
      const currentLevel = await findCurrentLevel(tx, userId);
      return createAttemptFeedback(existingAttempt, word, progress, currentLevel);
    }

    if (session.submittedAt) {
      throw new StudyDomainError("challenge_closed", 409, "Este exercício já foi respondido.");
    }

    const timedOut = now >= session.expiresAt;
    const correct = !timedOut && isAnswerCorrect(answer, word.word);
    const [previousProgress] = await tx
      .select()
      .from(userWordProgress)
      .where(and(
        eq(userWordProgress.userId, userId),
        eq(userWordProgress.wordId, word.id),
      ))
      .for("update")
      .limit(1);
    const schedule = updateReviewSchedule(
      previousProgress
        ? {
            consecutiveCorrect: previousProgress.consecutiveCorrect,
            intervalDays: previousProgress.intervalDays,
            easeFactor: previousProgress.easeFactor,
          }
        : null,
      correct,
      now,
    );
    const attempts = (previousProgress?.attempts ?? 0) + 1;
    const correctAttempts = (previousProgress?.correctAttempts ?? 0) + (correct ? 1 : 0);
    const incorrectAttempts = (previousProgress?.incorrectAttempts ?? 0) + (correct ? 0 : 1);
    const secondsSpent = Math.min(
      STUDY_TIMER_SECONDS,
      Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000)),
    );

    await tx.insert(userWordProgress).values({
      userId,
      wordId: word.id,
      attempts,
      correctAttempts,
      incorrectAttempts,
      consecutiveCorrect: schedule.consecutiveCorrect,
      intervalDays: schedule.intervalDays,
      easeFactor: schedule.easeFactor,
      isFavorite: previousProgress?.isFavorite ?? false,
      firstCorrectAt: previousProgress?.firstCorrectAt ?? (correct ? now : null),
      lastCorrectAt: correct ? now : (previousProgress?.lastCorrectAt ?? null),
      lastAnsweredAt: now,
      nextReviewAt: schedule.nextReviewAt,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [userWordProgress.userId, userWordProgress.wordId],
      set: {
        attempts,
        correctAttempts,
        incorrectAttempts,
        consecutiveCorrect: schedule.consecutiveCorrect,
        intervalDays: schedule.intervalDays,
        easeFactor: schedule.easeFactor,
        firstCorrectAt: previousProgress?.firstCorrectAt ?? (correct ? now : null),
        lastCorrectAt: correct ? now : (previousProgress?.lastCorrectAt ?? null),
        lastAnsweredAt: now,
        nextReviewAt: schedule.nextReviewAt,
        updatedAt: now,
      },
    });

    const [attempt] = await tx.insert(studyAttempts).values({
      sessionId: session.id,
      userId,
      wordId: word.id,
      answer,
      correct,
      timedOut,
      secondsSpent,
      hintsUsed: session.mode === "typed_with_hints",
      mode: session.mode,
      createdAt: now,
    }).returning();

    await tx.update(studySessions)
      .set({ submittedAt: now })
      .where(and(eq(studySessions.id, session.id), isNull(studySessions.submittedAt)));

    await maybeCompleteLevel(tx, userId, session.level, now);

    const [progress] = await tx.select().from(userWordProgress).where(and(
      eq(userWordProgress.userId, userId),
      eq(userWordProgress.wordId, word.id),
    )).limit(1);
    const currentLevel = await findCurrentLevel(tx, userId);

    return createAttemptFeedback(attempt, word, progress, currentLevel);
  });
}

type StudyTransaction = Parameters<Parameters<typeof withDbTransaction>[0]>[0];

async function lockUser(tx: StudyTransaction, userId: string): Promise<void> {
  const [user] = await tx.select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for("update")
    .limit(1);

  if (!user) {
    throw new StudyDomainError("unauthorized", 401, "É necessário entrar na conta.");
  }
}

async function ensureInitialLevel(
  tx: StudyTransaction,
  userId: string,
  now: Date,
): Promise<void> {
  await tx.insert(userLevelProgress)
    .values({ userId, level: "A1", unlockedAt: now })
    .onConflictDoNothing();
}

async function findCurrentLevel(
  tx: StudyTransaction,
  userId: string,
): Promise<CefrLevel | null> {
  const rows = await tx.select({ level: userLevelProgress.level, completedAt: userLevelProgress.completedAt })
    .from(userLevelProgress)
    .where(eq(userLevelProgress.userId, userId));
  const completed = new Set(rows.filter((row) => row.completedAt !== null).map((row) => row.level));
  return getCurrentLevel(completed);
}

async function maybeCompleteLevel(
  tx: StudyTransaction,
  userId: string,
  level: CefrLevel,
  now: Date,
): Promise<void> {
  const [levelProgress] = await tx.select()
    .from(userLevelProgress)
    .where(and(eq(userLevelProgress.userId, userId), eq(userLevelProgress.level, level)))
    .for("update")
    .limit(1);

  if (!levelProgress || levelProgress.completedAt) {
    return;
  }

  const [totalRow] = await tx.select({ value: count() })
    .from(words)
    .where(eq(words.level, level));
  const [knownRow] = await tx.select({ value: count() })
    .from(userWordProgress)
    .innerJoin(words, eq(words.id, userWordProgress.wordId))
    .where(and(
      eq(userWordProgress.userId, userId),
      eq(words.level, level!),
      gte(userWordProgress.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT),
    ));

  const totalWords = totalRow?.value ?? 0;
  const knownWords = knownRow?.value ?? 0;
  if (!canAdvanceLevel(knownWords, totalWords)) {
    return;
  }

  await tx.update(userLevelProgress)
    .set({ completedAt: now })
    .where(and(
      eq(userLevelProgress.userId, userId),
      eq(userLevelProgress.level, level),
      isNull(userLevelProgress.completedAt),
    ));

  const nextLevel = nextCefrLevel(level);
  if (nextLevel) {
    await tx.insert(userLevelProgress)
      .values({ userId, level: nextLevel, unlockedAt: now })
      .onConflictDoNothing();
  }
}

function createAttemptFeedback(
  attempt: typeof studyAttempts.$inferSelect,
  word: typeof words.$inferSelect,
  progress: typeof userWordProgress.$inferSelect | undefined,
  currentLevel: CefrLevel | null,
): AttemptFeedback {
  return {
    attemptId: attempt.id,
    answer: attempt.answer,
    correct: attempt.correct,
    timedOut: attempt.timedOut,
    word: {
      word: word.word,
      level: word.level,
      definition: word.definition,
      definitionPt: word.definitionPt,
      example: word.example,
      exampleTranslation: word.exampleTranslation,
      partOfSpeech: word.partOfSpeech,
      phonetic: word.phonetic,
      audioUrl: word.audioUrl,
    },
    progress: {
      attempts: progress?.attempts ?? 0,
      correctAttempts: progress?.correctAttempts ?? 0,
      incorrectAttempts: progress?.incorrectAttempts ?? 0,
      consecutiveCorrect: progress?.consecutiveCorrect ?? 0,
      known: isKnown(progress?.consecutiveCorrect ?? 0),
      nextReviewAt: progress?.nextReviewAt?.toISOString() ?? null,
    },
    currentLevel,
  };
}
