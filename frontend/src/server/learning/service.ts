import "server-only";
import {
  and,
  asc,
  count,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  lt,
  notExists,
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
  STUDY_SOURCES,
  updateReviewSchedule,
  type ChallengeMode,
  type PublicChallenge,
  type StudyQueue,
  type StudySource,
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

// A person answers at most about one word per second; this only stops scripted loops.
const MAX_CHALLENGES_PER_MINUTE = 150;

export type StudyBatchRequest = { id: string; position: number; size: number; source: StudySource };

function eligibleWords(
  tx: StudyTransaction, userId: string, queue: StudyQueue, source: StudySource, level: CefrLevel | null,
  now: Date, batchId?: string,
) {
  const misses = tx.select({
    wordId: studyAttempts.wordId,
    lastMiss: sql<Date | null>`max(${studyAttempts.createdAt}) filter (where not ${studyAttempts.correct} or ${studyAttempts.timedOut})`.as("last_miss"),
    lastPractice: sql<Date>`max(${studyAttempts.createdAt}) filter (where ${studySessions.practiceSource} = 'missed_words')`.as("last_practice"),
  }).from(studyAttempts).innerJoin(studySessions, eq(studyAttempts.sessionId, studySessions.id))
    .where(eq(studyAttempts.userId, userId)).groupBy(studyAttempts.wordId).as("misses");

  // Mistakes imported from the first version have no date, so they come after the dated ones.
  const lastMiss = sql`coalesce(${misses.lastMiss}, '-infinity'::timestamptz)`;

  const predicate = queue === "due_reviews" ? lte(userWordProgress.nextReviewAt, now)
    : source === "known_words" ? gte(userWordProgress.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT)
    : source === "missed_words" ? or(isNotNull(misses.lastMiss), gt(userWordProgress.incorrectAttempts, 0))
    : level ? and(eq(words.level, level), or(isNull(userWordProgress.userId),
      lt(userWordProgress.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT))) : sql`false`;

  const previous = batchId ? tx.select({ id: studySessions.id }).from(studySessions).where(and(
    eq(studySessions.batchId, batchId), eq(studySessions.userId, userId), eq(studySessions.wordId, words.id),
  )) : undefined;
  const order = queue === "due_reviews" ? [asc(userWordProgress.nextReviewAt), asc(words.id)]
    : source === "missed_words" ? [
      sql`case when ${misses.lastPractice} is null or ${lastMiss} > ${misses.lastPractice} then 0 else 1 end`,
      sql`case when ${lastMiss} <= ${misses.lastPractice} then ${misses.lastPractice} end asc nulls first`,
      sql`${lastMiss} desc`, asc(words.id),
    ] : source === "known_words" ? [sql`random()`] : [
      sql`case when ${userWordProgress.nextReviewAt} <= ${now.toISOString()}::timestamptz then 0 else 1 end`,
      asc(sql`coalesce(${userWordProgress.attempts}, 0)`), sql`random()`,
    ];

  return {
    query: tx.select({ id: words.id, word: words.word, level: words.level, definitionPt: words.definitionPt, definition: words.definition })
      .from(words).leftJoin(userWordProgress, and(eq(userWordProgress.userId, userId), eq(userWordProgress.wordId, words.id)))
      .leftJoin(misses, source === "missed_words" ? eq(misses.wordId, words.id) : sql`false`)
      .where(and(predicate, previous ? notExists(previous) : undefined)),
    order,
  };
}

export async function getStudyAvailability(userId: string, queue: StudyQueue) {
  return withDbTransaction(async tx => {
    const level = await findCurrentLevel(tx, userId);
    const now = new Date();
    const result: Record<StudySource, number> = { current_level: 0, known_words: 0, missed_words: 0 };
    for (const source of queue === "due_reviews" ? ["current_level"] as const : STUDY_SOURCES) {
      const { query } = eligibleWords(tx, userId, queue, source, level, now);
      const [row] = await tx.select({ total: count() }).from(query.as("eligible"));
      result[source] = row.total;
    }
    return result;
  }, { accessMode: "read only", isolationLevel: "repeatable read" });
}

function emptyPool(queue: StudyQueue, source: StudySource, level: CefrLevel | null) {
  if (queue === "due_reviews") return new StudyDomainError("no_reviews_pending", 409, "Não há revisões pendentes.");
  if (source === "known_words") return new StudyDomainError("no_known_words", 409, "Ainda não há palavras conhecidas. Acerte a mesma palavra duas vezes seguidas para praticá-la aqui.");
  if (source === "missed_words") return new StudyDomainError("no_missed_words", 409, "Você ainda não tem erros nem respostas fora do tempo para praticar.");
  if (!level) return new StudyDomainError("all_levels_completed", 409, "Todos os níveis disponíveis foram concluídos.");
  return new StudyDomainError("no_words_available", 409, "Não há mais palavras disponíveis nesta sessão.");
}

export async function createStudyChallenge(
  userId: string, mode: ChallengeMode, queue: StudyQueue = "current_level", batch?: StudyBatchRequest, now = new Date(),
): Promise<PublicChallenge> {
  return withDbTransaction(async tx => {
    await lockUser(tx, userId);

    const source = batch?.source ?? "current_level";
    let size: number | null = null;
    if (batch) {
      const sessions = await tx.select().from(studySessions).where(and(
        eq(studySessions.batchId, batch.id), eq(studySessions.userId, userId),
      )).orderBy(asc(studySessions.batchPosition));
      const first = sessions[0];
      const last = sessions.at(-1);
      if (first && (first.mode !== mode || first.queue !== queue || first.practiceSource !== source)) {
        throw new StudyDomainError("batch_conflict", 409, "A configuração desta sessão já foi definida.");
      }
      size = first?.batchSize ?? null;
      const existing = sessions.find(session => session.batchPosition === batch.position);
      if (existing) {
        const [word] = await tx.select({ word: words.word, definitionPt: words.definitionPt, definition: words.definition })
          .from(words).where(eq(words.id, existing.wordId));
        return { ...createPublicChallenge({
          challengeId: existing.id, word, level: existing.level, mode, queue,
          startedAt: existing.startedAt, expiresAt: existing.expiresAt,
        }), batch: { size: size!, position: batch.position, source } };
      }
      if (batch.position !== sessions.length + 1 || (last && !last.submittedAt) || (size !== null && batch.position > size)) {
        throw new StudyDomainError("invalid_batch_position", 409, "Responda à palavra atual antes de continuar.");
      }
    }

    const [recent] = await tx.select({ total: count() }).from(studySessions).where(and(
      eq(studySessions.userId, userId), gte(studySessions.startedAt, new Date(now.getTime() - 60_000)),
    ));
    if (recent.total >= MAX_CHALLENGES_PER_MINUTE) {
      throw new StudyDomainError("too_many_challenges", 429, "Muitos exercícios em pouco tempo. Aguarde um minuto.");
    }

    const level = await findCurrentLevel(tx, userId);
    const { query, order } = eligibleWords(tx, userId, queue, source, level, now, batch?.id);
    const candidates = await query.orderBy(...order).limit(batch && size === null ? batch.size : 1);
    const [candidate] = candidates;
    if (!candidate) throw emptyPool(queue, source, level);
    await ensureInitialLevel(tx, userId, now);

    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + STUDY_TIMER_SECONDS * 1000);
    size ??= candidates.length;
    await tx.insert(studySessions).values({
      id: challengeId, userId, wordId: candidate.id, level: candidate.level, mode, queue, startedAt: now, expiresAt,
      ...(batch && { batchId: batch.id, batchPosition: batch.position, batchSize: size, practiceSource: source }),
    });
    const challenge = createPublicChallenge({
      challengeId, mode, queue, level: candidate.level, startedAt: now, expiresAt, word: candidate,
    });
    return batch ? { ...challenge, batch: { size, position: batch.position, source } } : challenge;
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
    const practiceOnly = session.practiceSource === "known_words";
    const schedule = practiceOnly ? {
      consecutiveCorrect: previousProgress?.consecutiveCorrect ?? 0,
      intervalDays: previousProgress?.intervalDays ?? 0,
      easeFactor: previousProgress?.easeFactor ?? 2.5,
      nextReviewAt: previousProgress?.nextReviewAt ?? null,
    } : updateReviewSchedule(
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
    const reviewCorrect = correct && !practiceOnly;
    const firstCorrectAt = previousProgress?.firstCorrectAt ?? (reviewCorrect ? now : null);
    const lastCorrectAt = reviewCorrect ? now : (previousProgress?.lastCorrectAt ?? null);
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
      firstCorrectAt,
      lastCorrectAt,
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
        firstCorrectAt,
        lastCorrectAt,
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

    const levelBeforeEvaluation = await findCurrentLevel(tx, userId);
    if (!practiceOnly && levelBeforeEvaluation && word.level === levelBeforeEvaluation) {
      await maybeCompleteLevel(tx, userId, levelBeforeEvaluation, now);
    }

    const [progress] = await tx.select().from(userWordProgress).where(and(
      eq(userWordProgress.userId, userId),
      eq(userWordProgress.wordId, word.id),
    )).limit(1);
    const currentLevel = await findCurrentLevel(tx, userId);

    return createAttemptFeedback(attempt, word, progress, currentLevel);
  });
}

export type StudyTransaction = Parameters<Parameters<typeof withDbTransaction>[0]>[0];

export async function lockUser(tx: StudyTransaction, userId: string): Promise<void> {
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

/** Imported words may satisfy more than one level at once. */
export async function completeReachedLevels(tx: StudyTransaction, userId: string, now: Date): Promise<void> {
  await ensureInitialLevel(tx, userId, now);
  for (let level = await findCurrentLevel(tx, userId); level;) {
    await maybeCompleteLevel(tx, userId, level, now);
    const next = await findCurrentLevel(tx, userId);
    if (next === level) return;
    level = next;
  }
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
