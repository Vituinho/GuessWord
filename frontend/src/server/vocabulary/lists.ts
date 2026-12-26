import "server-only";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db, withDbTransaction } from "@/server/db";
import { vocabularyLists as lists, vocabularyListItems as items, words, userWordProgress } from "@/server/db/schema";
import { paginate, type Page } from "@/domain/vocabulary/library";
import { known, ownProgress, studied, wordSummary, progressFields, summarizeWord } from "./library";
import { StudyDomainError } from "@/server/learning/errors";
import { lockUser } from "@/server/learning/service";

const owned = (userId: string, id: string) => and(eq(lists.userId, userId), eq(lists.id, id));
const listFields = { id: lists.id, name: lists.name, description: lists.description, updatedAt: lists.updatedAt };
const stats = {
  words: count(items.wordId),
  studied: sql<number>`count(*) filter (where ${studied})`.mapWith(Number),
  known: sql<number>`count(*) filter (where ${known})`.mapWith(Number),
};
type ListFields = { name: string; description: string | null };

export async function getLists(userId: string, page: Page, wordId?: number) {
  const rows = await db.select({ ...listFields, progress: stats, ...(wordId ? { member: sql<boolean>`coalesce(bool_or(${items.wordId} = ${wordId}), false)` } : {}) }).from(lists)
    .leftJoin(items, eq(items.listId, lists.id))
    .leftJoin(userWordProgress, and(eq(userWordProgress.userId, userId), eq(userWordProgress.wordId, items.wordId)))
    .where(eq(lists.userId, userId)).groupBy(lists.id)
    .orderBy(desc(lists.updatedAt), desc(lists.id)).limit(page.limit + 1).offset(page.offset);
  return paginate(rows, page);
}

export async function getList(userId: string, id: string, page: Page) {
  return withDbTransaction(async tx => {
    const [list] = await tx.select({ ...listFields, progress: stats }).from(lists)
      .leftJoin(items, eq(items.listId, lists.id))
      .leftJoin(userWordProgress, and(eq(userWordProgress.userId, userId), eq(userWordProgress.wordId, items.wordId)))
      .where(owned(userId, id)).groupBy(lists.id);
    if (!list) return null;
    const rows = await tx.select({ word: wordSummary, progress: progressFields }).from(items)
      .innerJoin(words, eq(words.id, items.wordId)).leftJoin(userWordProgress, ownProgress(userId))
      .where(eq(items.listId, id)).orderBy(asc(words.wordKey)).limit(page.limit + 1).offset(page.offset);
    return { ...list, ...paginate(rows.map(row => ({ ...row.word, progress: summarizeWord(row.progress) })), page) };
  }, { accessMode: "read only", isolationLevel: "repeatable read" });
}

/** Everything else a person can store is bounded by the catalog. */
const MAX_LISTS = 100;

export async function createList(userId: string, fields: ListFields, wordId?: number) {
  return withDbTransaction(async tx => {
    await lockUser(tx, userId);
    if (await tx.$count(lists, eq(lists.userId, userId)) >= MAX_LISTS) {
      throw new StudyDomainError("too_many_lists", 409, `Você chegou ao limite de ${MAX_LISTS} listas. Exclua uma para criar outra.`);
    }
    if (wordId && !(await tx.select({ id: words.id }).from(words).where(eq(words.id, wordId)).limit(1)).length) return null;
    const [list] = await tx.insert(lists).values({ userId, ...fields }).returning(listFields);
    if (wordId) await tx.insert(items).values({ listId: list.id, wordId });
    return list;
  });
}

export async function editList(userId: string, id: string, fields: ListFields) {
  const [list] = await db.update(lists).set({ ...fields, updatedAt: new Date() })
    .where(owned(userId, id)).returning(listFields);
  return list ?? null;
}

export async function removeList(userId: string, id: string) {
  const [list] = await db.delete(lists).where(owned(userId, id)).returning({ id: lists.id });
  return list ?? null;
}

export async function setListItem(userId: string, id: string, wordId: number, present: boolean) {
  return withDbTransaction(async tx => {
    const [list] = await tx.select({ id: lists.id }).from(lists).where(owned(userId, id)).for("update");
    if (!list) return null;
    if (present) {
      const [word] = await tx.select({ id: words.id }).from(words).where(eq(words.id, wordId));
      if (!word) return null;
      await tx.insert(items).values({ listId: id, wordId }).onConflictDoNothing();
    } else {
      await tx.delete(items).where(and(eq(items.listId, id), eq(items.wordId, wordId)));
    }
    return { present };
  });
}
