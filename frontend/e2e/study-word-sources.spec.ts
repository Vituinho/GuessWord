import { randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { STUDY_SESSION_SIZES, STUDY_SOURCES } from "../src/domain/learning/policy";
import { getKnownWordsRequired } from "../src/domain/vocabulary/levels";

const localDatabase = "postgresql://postgres@127.0.0.1:55431/guessword_study_test";
// Runs on the isolated development branch, or on a local PostgreSQL fixture when one is set up.
const local = process.env.GW_LOCAL_STUDY_TEST === "1";
test.skip(!local && process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the development branch or the local study database");

async function fixture(request: APIRequestContext, baseURL: string) {
  if (local && process.env.DATABASE_URL !== localDatabase) throw new Error("Expected the local study database");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const email = `gw-study-${randomUUID()}@example.com`;
  const options = { headers: { origin: baseURL, "x-forwarded-for": `198.19.${parseInt(email.slice(9, 11), 16)}.${parseInt(email.slice(11, 13), 16)}` } };
  try {
    const { rows: [target] } = await db.query(`select current_database() as name, current_setting('neon.branch_id', true) as branch,
      (select count(*)::int from words) as words`);
    expect(target).toMatchObject(local
      ? { name: "guessword_study_test", words: 1000 }
      : { name: "neondb", branch: "br-holy-shape-b6jokil2", words: 1000 });
    const signup = await request.post("/api/auth/sign-up/email", {
      ...options, data: { email, name: "Prática local", password: randomUUID() },
    });
    expect(signup.status()).toBe(200);
    const { user } = await signup.json();
    return {
      db, id: user.id as string, options,
      close: async () => {
        try { await db.query("delete from users where id=$1 and email=$2", [user.id, email]); }
        finally { await db.end(); }
      },
    };
  } catch (error) {
    await db.end();
    throw error;
  }
}

async function mixedWords(db: Pool) {
  const { rows } = await db.query<{ id: number }>(`
    select id from (select id,level,row_number() over(partition by level order by id) as n from words) ranked
    where n<=10 order by n,level
  `);
  return rows.map(row => row.id);
}

async function markKnown(db: Pool, userId: string, ids: number[]) {
  await db.query(`
    insert into user_word_progress(user_id,word_id,attempts,correct_attempts,consecutive_correct,interval_days,ease_factor,next_review_at)
    select $1,id,3,3,3,7,2.8,date_trunc('day',now())+interval '7 days' from unnest($2::int[]) id
  `, [userId, ids]);
}

async function recordMisses(db: Pool, userId: string, ids: number[]) {
  await db.query(`
    with created as (
      insert into study_sessions(user_id,word_id,level,mode,queue,started_at,expires_at,submitted_at)
      select $1,w.id,w.level,'typed_without_hints','current_level',
        now()-n*interval '1 minute',now()-n*interval '1 minute'+interval '20 seconds',now()-n*interval '1 minute'+interval '20 seconds'
      from unnest($2::int[]) with ordinality as picked(id,n) join words w using(id)
      returning id,word_id,submitted_at
    )
    insert into study_attempts(session_id,user_id,word_id,answer,correct,timed_out,seconds_spent,mode,created_at)
    select created.id,$1,word_id,'',false,n%2=0,20,'typed_without_hints',submitted_at
    from created join unnest($2::int[]) with ordinality as picked(id,n) on picked.id=word_id
  `, [userId, ids]);
}

for (const source of STUDY_SOURCES) {
  test(`${source} selects distinct eligible words for all five sizes`, async ({ request, baseURL }) => {
    test.setTimeout(local ? 150_000 : 400_000);
    const { db, id, options, close } = await fixture(request, baseURL!);
    try {
      const ids = await mixedWords(db);
      if (source === "known_words") await markKnown(db, id, ids);
      if (source === "missed_words") await recordMisses(db, id, ids);
      const periods = "consecutive_correct,interval_days,ease_factor,next_review_at,first_correct_at,last_correct_at";
      const before = source === "known_words" ? (await db.query(`
        select word_id,${periods} from user_word_progress where user_id=$1 order by word_id
      `, [id])).rows : [];
      for (const [sizeIndex, size] of STUDY_SESSION_SIZES.entries()) {
        const batchId = randomUUID();
        const mode = sizeIndex % 2 === 0 ? "typed_without_hints" : "typed_with_hints";
        const create = (position: number) => request.post("/api/study/challenges", {
          ...options, data: { batchId, position, source, size, mode },
        });
        for (let position = 1; position <= size; position++) {
          const created = await create(position);
          expect(created.status()).toBe(200);
          const challenge = await created.json();
          expect(challenge.batch).toEqual({ size, position, source });
          expect(Boolean(challenge.prompt)).toBe(mode === "typed_with_hints");
          let answer = "zzz";
          if (sizeIndex === 0 && position === 1) {
            const replay = await create(position);
            expect((await replay.json()).challengeId).toBe(challenge.challengeId);
            expect((await create(position + 1)).status()).toBe(409);
            const { rows: [selected] } = await db.query("select w.id,w.word from study_sessions s join words w on w.id=s.word_id where s.id=$1", [challenge.challengeId]);
            if (source === "missed_words") {
              expect(selected.id).toBe(ids[0]);
              answer = selected.word;
            }
            if (source === "known_words") {
              await db.query("update study_sessions set expires_at=started_at+interval '1 millisecond' where id=$1 and user_id=$2", [challenge.challengeId, id]);
            }
          }
          if (source === "known_words" && sizeIndex === 0 && position === 2) {
            const { rows: [selected] } = await db.query("select w.word from study_sessions s join words w on w.id=s.word_id where s.id=$1", [challenge.challengeId]);
            answer = selected.word;
          }
          const submit = () => request.post(`/api/study/challenges/${challenge.challengeId}/submit`, { ...options, data: { answer } });
          const submitted = await submit();
          expect(submitted.status()).toBe(200);
          if (sizeIndex === 0 && position === 1) {
            const feedback = await submitted.json();
            expect((await (await submit()).json()).attemptId).toBe(feedback.attemptId);
            if (source === "known_words") expect(feedback).toMatchObject({ timedOut: true, progress: { known: true, consecutiveCorrect: 3 } });
            if (source === "missed_words") expect(feedback).toMatchObject({ correct: true, progress: { consecutiveCorrect: 1, known: false, nextReviewAt: expect.any(String) } });
          }
        }
        const { rows } = await db.query<{ word_id: number; level: string; attempts: number }>(`
          select s.word_id,s.level,count(a.id)::int as attempts from study_sessions s left join study_attempts a on a.session_id=s.id
          where s.user_id=$1 and s.batch_id=$2 group by s.id order by s.batch_position
        `, [id, batchId]);
        expect(new Set(rows.map(row => row.word_id)).size).toBe(size);
        expect(rows.every(row => row.attempts === 1)).toBe(true);
        expect(rows.every(row => source === "current_level" ? row.level === "A1" : ids.includes(row.word_id))).toBe(true);
        if (size === 50 && source !== "current_level") expect(new Set(rows.map(row => row.level)).size).toBe(6);
      }
      if (source === "known_words") {
        expect((await db.query(`select word_id,${periods} from user_word_progress where user_id=$1 order by word_id`, [id])).rows).toEqual(before);
      }
      expect((await db.query("select level,completed_at from user_level_progress where user_id=$1", [id])).rows)
        .toEqual([{ level: "A1", completed_at: null }]);
      if (source === "current_level") {
        const { rows: a1 } = await db.query("select id,word from words where level='A1' order by id");
        const required = getKnownWordsRequired(a1.length)!;
        const target = a1[required - 1];
        await db.query(`
          insert into user_word_progress(user_id,word_id,attempts,correct_attempts,incorrect_attempts,consecutive_correct)
          select $1,id,2,2,0,2 from unnest($2::int[]) id
          on conflict (user_id,word_id) do update set attempts=2,correct_attempts=2,incorrect_attempts=0,consecutive_correct=2
        `, [id, a1.slice(0, required - 1).map(word => word.id)]);
        await db.query(`
          insert into user_word_progress(user_id,word_id,attempts,correct_attempts,consecutive_correct,next_review_at)
          values ($1,$2,1,1,1,now()-interval '1 hour')
          on conflict (user_id,word_id) do update set attempts=1,correct_attempts=1,incorrect_attempts=0,
            consecutive_correct=1,next_review_at=excluded.next_review_at
        `, [id, target.id]);
        const batch = { batchId: randomUUID(), mode: "typed_without_hints", size: 5, source };
        const first = await (await request.post("/api/study/challenges", { ...options, data: { ...batch, position: 1 } })).json();
        const unlock = await request.post(`/api/study/challenges/${first.challengeId}/submit`, { ...options, data: { answer: target.word } });
        expect(await unlock.json()).toMatchObject({ correct: true, currentLevel: "A2" });
        const next = await request.post("/api/study/challenges", { ...options, data: { ...batch, position: 2 } });
        expect(await next.json()).toMatchObject({ level: "A2", batch: { position: 2 } });
      }
    } finally {
      await close();
    }
  });
}

test("the starter explains empty and short pools and keeps the selected source", async ({ page, baseURL }) => {
  const { db, id, options, close } = await fixture(page.request, baseURL!);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/aprender");
    const source = page.getByLabel("Fonte das palavras");
    const size = page.getByLabel("Palavras por sessão");
    const start = page.getByRole("button", { name: "Digitação sem dicas" });
    await expect(size.locator("option")).toHaveText(STUDY_SESSION_SIZES.map(value => `${value} palavras`));
    for (const [value, message, code] of [
      ["known_words", /ainda não tem palavras conhecidas/, "no_known_words"],
      ["missed_words", /ainda não tem erros/, "no_missed_words"],
    ] as const) {
      await source.selectOption(value);
      await expect(page.getByText(message)).toBeVisible();
      await expect(start).toBeDisabled();
      const refused = await page.request.post("/api/study/challenges", {
        ...options, data: { batchId: randomUUID(), position: 1, size: 50, source: value, mode: "typed_without_hints" },
      });
      expect(refused.status()).toBe(409);
      expect((await refused.json()).error).toBe(code);
    }
    const ids = await mixedWords(db);
    await markKnown(db, id, ids.slice(1, 3));
    await recordMisses(db, id, [ids[4]]);
    await page.reload();
    await size.selectOption("50");
    await source.selectOption("known_words");
    await expect(page.getByText("2 palavras disponíveis. A sessão terá 2.")).toBeVisible();
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
    await start.click();
    await expect(page.locator(".gw-session-progress strong")).toHaveText("1 / 2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const skip = page.getByRole("button", { name: "Não sei", exact: true });
    await page.getByLabel("Sua resposta").fill("zzz");
    await expect(page.locator(".gw-letter-slot").first()).toHaveText("z");
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(page.getByText("Resposta incorreta.", { exact: true })).toBeVisible();
    // Touching the correction pauses the countdown, so retrying from memory has no deadline.
    await page.clock.runFor(2_000);
    await page.getByRole("button", { name: "Ocultar e praticar de memória" }).click();
    await page.clock.runFor(20_000);
    await page.getByRole("button", { name: "Voltar ao resultado" }).click();
    await page.clock.runFor(20_000);
    await expect(page.locator(".gw-session-progress strong")).toHaveText("1 / 2");
    await page.getByRole("button", { name: "Próxima palavra" }).click();
    await expect(page.locator(".gw-session-progress strong")).toHaveText("2 / 2");
    await skip.click();
    await expect(page.getByText("Você escolheu “Não sei”.", { exact: true })).toBeVisible();
    await page.clock.runFor(4_999);
    await expect(page.getByRole("heading", { name: "Sessão concluída" })).toBeHidden();
    await page.clock.runFor(1);
    await expect(page.getByRole("heading", { name: "Sessão concluída" })).toBeVisible();
    await expect(page.locator(".gw-feedback")).toContainText("2 / 2");
    await page.getByRole("button", { name: "Nova sessão" }).click();
    await source.selectOption("missed_words");
    await expect(page.getByText("3 palavras disponíveis. A sessão terá 3.")).toBeVisible();
  } finally {
    await close();
  }
});
