import { accuracy } from "@/domain/vocabulary/library";
import { CEFR_LEVELS, getKnownWordsRequired, nextCefrLevel, type CefrLevel } from "@/domain/vocabulary/levels";

export const ANALYTICS_ZONE = "America/Sao_Paulo";
export const PERIODS = ["7", "30", "90", "all"] as const;
export const MODES = ["typed_with_hints", "typed_without_hints", "review"] as const;
export const RESULTS = ["correct", "incorrect", "timed_out"] as const;
export type Period = typeof PERIODS[number];
export type HistoryFilters = {
  level?: CefrLevel;
  mode?: typeof MODES[number];
  result?: typeof RESULTS[number];
  search?: string;
};
type Query = Record<string, string | string[] | undefined>;
function option<T extends string>(choices: readonly T[], value: Query[string]) {
  return typeof value === "string" ? choices.find(choice => choice === value) : undefined;
}
export function parseProgressQuery(query: Query) {
  return {
    period: option(PERIODS, query.period) ?? "30",
    order: query.order === "asc" ? "asc" as const : "desc" as const,
    offset: typeof query.offset === "string" && /^\d{1,6}$/.test(query.offset) ? Number(query.offset) : 0,
    filters: {
      level: option(CEFR_LEVELS, query.level), mode: option(MODES, query.mode),
      result: option(RESULTS, query.result),
      search: typeof query.search === "string" ? query.search.trim().slice(0, 100) : undefined,
    },
  };
}

export function summarizeAttempts(attempts: number, correct: number) {
  return { attempts, correct, errors: attempts - correct, accuracy: accuracy(correct, attempts) };
}

export function levelCoverage(level: CefrLevel, known: number, total: number) {
  const target = getKnownWordsRequired(total);
  return { coverage: total ? known / total : 0, target, remaining: target === null ? null : Math.max(0, target - known), next: nextCefrLevel(level) };
}
