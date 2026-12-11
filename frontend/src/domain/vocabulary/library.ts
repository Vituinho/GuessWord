export const MAX_PAGE_SIZE = 50;
export const WORD_VIEWS = ["current", "catalog", "studied", "known", "lost", "favorites", "due", "mastered"] as const;
export type WordView = (typeof WORD_VIEWS)[number];
export type Page = { limit: number; offset: number };

export function paginate<T>(rows: T[], { limit, offset }: Page) {
  return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
}

export function accuracy(correct: number, attempts: number) {
  return attempts === 0 ? null : correct / attempts;
}
