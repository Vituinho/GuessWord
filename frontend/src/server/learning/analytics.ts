import "server-only";
import { and, desc, eq, gt, lte, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { studyAttempts as a, studySessions as s, userWordProgress as p, words as w } from "@/server/db/schema";
import { ANALYTICS_ZONE, summarizeAttempts, type Period } from "@/domain/learning/analytics";
import { lost } from "@/server/vocabulary/library";

type DayRow = { day: string; attempts: number; correct: number; vocabulary: number; newWords: number };
type TotalsRow = { days: number; attempts: number; correct: number; studied: number };
type ModeRow = { mode: string; attempts: number; correct: number };
type AnalyticsRow = { daily: DayRow[]; totals: TotalsRow; modes: ModeRow[] };

export async function getLearningAnalytics(userId: string, period: Period) {
  const days = period === "all" ? null : Number(period);
  const { rows } = await db.execute<AnalyticsRow>(sql`
    with activity as (
      select (${a.createdAt} at time zone ${ANALYTICS_ZONE})::date as day,
        ${a.wordId} as word_id, ${a.correct} as correct, ${a.mode} as mode, ${a.sessionId} as session_id
      from ${a} where ${a.userId} = ${userId}
    ), bounds as (
      select (now() at time zone ${ANALYTICS_ZONE})::date as last_day,
        case when ${days}::int is null then min(day)
          else (now() at time zone ${ANALYTICS_ZONE})::date - (${days}::int - 1) end as first_day
      from activity
    ), by_day as (
      select day, count(*)::int as attempts, count(*) filter (where correct)::int as correct
      from activity group by day
    ), first_seen as (
      select min(day) as day from activity group by word_id
    ), new_words as (
      select day, count(*)::int as total from first_seen group by day
    ), series as (
      select (bounds.first_day + n)::date as day from bounds
      cross join lateral generate_series(0, bounds.last_day - bounds.first_day) as days(n)
    ), timeline as (
      select series.day, coalesce(by_day.attempts, 0) as attempts, coalesce(by_day.correct, 0) as correct,
        coalesce(new_words.total, 0) as "newWords",
        ((select count(*) from first_seen where first_seen.day < (select first_day from bounds)) +
          sum(coalesce(new_words.total, 0)) over (order by series.day))::int as vocabulary
      from series left join by_day using (day) left join new_words using (day)
    ), mode_totals as (
      select case when ${s.queue} = 'due_reviews' then 'review' else activity.mode::text end as mode,
        count(*)::int as attempts, count(*) filter (where activity.correct)::int as correct
      from activity join ${s} on ${s.id} = activity.session_id and ${s.userId} = ${userId}
      cross join bounds where activity.day between bounds.first_day and bounds.last_day
      group by 1
    )
    select
      coalesce((select jsonb_agg(to_jsonb(timeline) order by day) from timeline), '[]'::jsonb) as daily,
      (select jsonb_build_object('days', count(*), 'attempts', coalesce(sum(attempts),0),
        'correct', coalesce(sum(correct),0), 'studied', (select count(*) from first_seen)) from by_day) as totals,
      coalesce((select jsonb_agg(to_jsonb(mode_totals)) from mode_totals), '[]'::jsonb) as modes
  `);
  const { daily, totals, modes } = rows[0];
  const periodTotals = daily.reduce((acc, day) => ({ attempts: acc.attempts + day.attempts, correct: acc.correct + day.correct }), { attempts: 0, correct: 0 });
  return {
    totals: { ...summarizeAttempts(totals.attempts, totals.correct), days: totals.days, studied: totals.studied },
    periodTotals: summarizeAttempts(periodTotals.attempts, periodTotals.correct),
    daily: daily.map(day => ({ ...day, ...summarizeAttempts(day.attempts, day.correct) })),
    modes: modes.map(mode => ({ mode: mode.mode, ...summarizeAttempts(mode.attempts, mode.correct) })),
  };
}

export async function getLearningDifficulties(userId: string) {
  const due = lte(p.nextReviewAt, sql`now()`);
  const fields = { id: w.id, word: w.word, definitionPt: w.definitionPt, level: w.level,
    errors: p.incorrectAttempts, attempts: p.attempts, streak: p.consecutiveCorrect,
    last: p.lastAnsweredAt, next: p.nextReviewAt, due: sql<boolean>`coalesce(${due}, false)` };
  const query = () => db.select(fields).from(p).innerJoin(w, eq(w.id, p.wordId));
  const [hardest, attention] = await Promise.all([
    query().where(and(eq(p.userId, userId), gt(p.incorrectAttempts, 0)))
      .orderBy(desc(p.incorrectAttempts), sql`${p.lastAnsweredAt} desc nulls last`, w.id).limit(10),
    query().where(and(eq(p.userId, userId), or(due, lost)))
      .orderBy(sql`case when ${due} then 0 else 1 end`, sql`case when ${due} then ${p.nextReviewAt} end`, sql`${p.lastAnsweredAt} desc nulls last`, desc(p.incorrectAttempts), w.id).limit(6),
  ]);
  return { hardest, attention };
}

/** Days in a row with at least one answer. Today still counts as open until it ends. */
export async function getStreak(userId: string) {
  const { rows: [row] } = await db.execute<{ current: number; best: number }>(sql`
    with days as (
      select distinct (${a.createdAt} at time zone ${ANALYTICS_ZONE})::date as day from ${a} where ${a.userId} = ${userId}
    ), runs as (
      select count(*)::int as length, max(day) as last_day
      from (select day, day - (row_number() over (order by day))::int as run from days) as numbered group by run
    )
    select coalesce(max(length), 0)::int as best,
      coalesce(max(length) filter (where last_day >= (now() at time zone ${ANALYTICS_ZONE})::date - 1), 0)::int as current
    from runs
  `);
  return row;
}

export async function getPracticeWeek(userId: string) {
  const { rows } = await db.execute<{ day: string; attempts: number }>(sql`
    with dates as (
      select (now() at time zone ${ANALYTICS_ZONE})::date - n as day
      from generate_series(0, 6) as offset_days(n)
    )
    select to_char(dates.day, 'YYYY-MM-DD') as day, count(${a.id})::int as attempts
    from dates left join ${a} on ${a.userId} = ${userId}
      and ${a.createdAt} >= (dates.day::timestamp at time zone ${ANALYTICS_ZONE})
      and ${a.createdAt} < ((dates.day + 1)::timestamp at time zone ${ANALYTICS_ZONE})
    group by dates.day order by dates.day
  `);
  return rows;
}
