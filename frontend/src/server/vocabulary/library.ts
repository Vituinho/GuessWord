import "server-only";
import { and, asc, count, desc, eq, getTableColumns, gt, gte, ilike, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { studyAttempts as a, studySessions as s, userLevelProgress as levels, userWordProgress as p, words as w } from "@/server/db/schema";
import type { HistoryFilters } from "@/domain/learning/analytics";
import { CEFR_LEVELS, getCurrentLevel, type CefrLevel } from "@/domain/vocabulary/levels";
import { KNOWN_AFTER_CONSECUTIVE_CORRECT, isKnown } from "@/domain/learning/policy";
import { accuracy, paginate, type Page, type WordView } from "@/domain/vocabulary/library";

export const wordSummary = { id: w.id, word: w.word, level: w.level, partOfSpeech: w.partOfSpeech };
const { sourceRecord: _source, ...wordFields } = getTableColumns(w);
void _source;
export const progressFields = {
  attempts: p.attempts, correctAttempts: p.correctAttempts, incorrectAttempts: p.incorrectAttempts,
  consecutiveCorrect: p.consecutiveCorrect, isFavorite: p.isFavorite, nextReviewAt: p.nextReviewAt,
};
export const known = gte(p.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT);
export const studied = gt(p.attempts, 0);
export const lost = and(gt(p.incorrectAttempts, 0), lt(p.consecutiveCorrect, KNOWN_AFTER_CONSECUTIVE_CORRECT));
const due = lte(p.nextReviewAt, sql`now()`);
export const ownProgress = (userId: string) => and(eq(p.userId, userId), eq(p.wordId, w.id));

export function summarizeWord(progress: Pick<typeof p.$inferSelect, keyof typeof progressFields> | null) {
  return {
    attempts: progress?.attempts ?? 0,
    correctAttempts: progress?.correctAttempts ?? 0,
    incorrectAttempts: progress?.incorrectAttempts ?? 0,
    consecutiveCorrect: progress?.consecutiveCorrect ?? 0,
    isFavorite: progress?.isFavorite ?? false,
    nextReviewAt: progress?.nextReviewAt ?? null,
    known: isKnown(progress?.consecutiveCorrect ?? 0),
    lost: (progress?.incorrectAttempts ?? 0) > 0 && !isKnown(progress?.consecutiveCorrect ?? 0),
  };
}

async function completedLevels(userId: string) {
  const rows = await db.select().from(levels).where(eq(levels.userId, userId));
  return new Set(rows.filter(row => row.completedAt).map(row => row.level));
}

export async function listWords(userId: string, options: Page & { view: WordView; search?: string; partOfSpeech?: string; cefr?: CefrLevel }) {
  if (options.view === "mastered") return { ...paginate([], options), available: false };
  const level = options.view === "current" ? getCurrentLevel(await completedLevels(userId)) : null;
  if (options.view === "current" && !level) return { ...paginate([], options), available: true };
  const views = { current: level ? eq(w.level, level) : undefined, catalog: undefined, studied, known, lost, due, favorites: eq(p.isFavorite, true) };
  const term = options.search && `%${options.search.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db.select({ word: wordSummary, progress: progressFields }).from(w)
    .leftJoin(p, ownProgress(userId))
    .where(and(views[options.view], options.cefr ? eq(w.level, options.cefr) : undefined,
      term ? or(ilike(w.word, term), ilike(w.definitionPt, term)) : undefined,
      options.partOfSpeech ? eq(w.partOfSpeech, options.partOfSpeech) : undefined))
    .orderBy(...(options.view === "due" ? [asc(p.nextReviewAt), asc(w.wordKey)] : [asc(w.wordKey)]))
    .limit(options.limit + 1).offset(options.offset);
  return { ...paginate(rows.map(row => ({ ...row.word, progress: summarizeWord(row.progress) })), options), available: true };
}

export async function getWord(userId: string, wordId: number) {
  const [row] = await db.select({ word: wordFields, progress: progressFields }).from(w)
    .leftJoin(p, ownProgress(userId)).where(eq(w.id, wordId)).limit(1);
  return row ? { ...row.word, progress: summarizeWord(row.progress) } : null;
}

export const progressCounts = {
  total: count(w.id),
  studied: sql<number>`count(*) filter (where ${studied})`.mapWith(Number),
  known: sql<number>`count(*) filter (where ${known})`.mapWith(Number),
  lost: sql<number>`count(*) filter (where ${lost})`.mapWith(Number),
  pendingReviews: sql<number>`count(*) filter (where ${due})`.mapWith(Number),
  attempts: sql<number>`coalesce(sum(${p.attempts}), 0)`.mapWith(Number),
  correct: sql<number>`coalesce(sum(${p.correctAttempts}), 0)`.mapWith(Number),
};

export async function getProgress(userId: string) {
  const [completed, rows] = await Promise.all([
    completedLevels(userId),
    db.select({ level: w.level, ...progressCounts }).from(w).leftJoin(p, ownProgress(userId)).groupBy(w.level),
  ]);
  const empty = { total: 0, studied: 0, known: 0, lost: 0, pendingReviews: 0, attempts: 0, correct: 0 };
  const totals = { ...empty };
  const byLevel = CEFR_LEVELS.map(level => {
    const metrics = rows.find(row => row.level === level) ?? empty;
    for (const key of Object.keys(empty) as (keyof typeof empty)[]) totals[key] += metrics[key];
    return { ...metrics, level, completed: completed.has(level), accuracy: accuracy(metrics.correct, metrics.attempts) };
  });
  return { currentLevel: getCurrentLevel(completed), byLevel, totals: { ...totals, accuracy: accuracy(totals.correct, totals.attempts) } };
}

export async function getHistory(userId: string, page: Page, order: "asc" | "desc", filters: HistoryFilters = {}) {
  const sort = order === "asc" ? asc : desc;
  const term = filters.search && `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`;
  const results = { correct: eq(a.correct, true), incorrect: and(eq(a.correct, false), eq(a.timedOut, false)), timed_out: eq(a.timedOut, true) };
  const mode = filters.mode === "review" ? eq(s.queue, "due_reviews")
    : filters.mode ? and(eq(a.mode, filters.mode), eq(s.queue, "current_level")) : undefined;
  const historicalWord = sql<string>`case
    when ${s.createdAt} < (${w.metadata}->>'editorialAppliedAt')::timestamptz
    then coalesce(${w.metadata}->'curation'->>'historicalHeadword', ${w.word})
    else ${w.word} end`;
  const rows = await db.select({
    id: a.id, word: { ...wordSummary, word: historicalWord, level: s.level }, answer: a.answer, correct: a.correct,
    timedOut: a.timedOut, mode: a.mode, queue: s.queue, seconds: a.secondsSpent, createdAt: a.createdAt,
  }).from(a).innerJoin(w, eq(w.id, a.wordId))
    .innerJoin(s, and(eq(s.id, a.sessionId), eq(s.userId, userId)))
    .where(and(eq(a.userId, userId), filters.level ? eq(s.level, filters.level) : undefined,
      filters.result ? results[filters.result] : undefined, mode, term ? ilike(historicalWord, term) : undefined))
    .orderBy(sort(a.createdAt), sort(a.id)).limit(page.limit + 1).offset(page.offset);
  return paginate(rows, page);
}

export async function setFavorite(userId: string, wordId: number, favorite: boolean) {
  const [word] = await db.select({ id: w.id }).from(w).where(eq(w.id, wordId));
  if (!word) return null;
  if (favorite) {
    await db.insert(p).values({ userId, wordId, isFavorite: true }).onConflictDoUpdate({
      target: [p.userId, p.wordId], set: { isFavorite: true },
    });
  } else {
    await db.update(p).set({ isFavorite: false }).where(and(eq(p.userId, userId), eq(p.wordId, wordId)));
  }
  return { isFavorite: favorite };
}

export async function getNextReview(userId: string) {
  const [row] = await db.select({ next: p.nextReviewAt }).from(p)
    .where(and(eq(p.userId, userId), gt(p.nextReviewAt, sql`now()`)))
    .orderBy(asc(p.nextReviewAt)).limit(1);
  return row?.next ?? null;
}
