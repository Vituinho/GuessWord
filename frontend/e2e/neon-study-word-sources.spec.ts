import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";
import type { PublicChallenge } from "../src/domain/learning/policy";
import { getKnownWordsRequired } from "../src/domain/vocabulary/levels";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the verified Neon development branch");

test("real browser practices all three word sources on development Neon", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).hostname.endsWith(".neon.tech")) throw new Error("Expected a development Neon connection");
  const db = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10000 });
  const email = `gw-source-neon-${randomUUID()}@example.com`;
  const otherEmail = `gw-source-neon-other-${randomUUID()}@example.com`;
  const password = randomUUID();
  const [ipA, ipB, ipC, ipD] = randomBytes(4);
  const ip = `198.19.${ipA}.${ipB}`;
  const otherIp = `198.19.${ipC}.${ipD}`;
  const origin = new URL(baseURL!).origin;
  const options = { headers: { origin, "x-forwarded-for": ip } };
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  let safe = false;
  let userId = "";
  try {
    const { rows: [target] } = await db.query(`
      select current_database()='neondb' and current_setting('neon.branch_id',true)='br-holy-shape-b6jokil2'
        and current_setting('neon.project_id',true)='long-band-55477868' as allowed
    `);
    expect(target.allowed).toBe(true);
    const { rows: [collision] } = await db.query(
      "select exists(select from rate_limits where split_part(key,'|',1) in ($1,$2)) as used",
      [ip, otherIp],
    );
    expect(collision.used).toBe(false);
    safe = true;
    const signup = await page.request.post("/api/auth/sign-up/email", {
      ...options, data: { email, password, name: "Integração de fontes" },
    });
    expect(signup.status()).toBe(200);
    userId = (await signup.json()).user.id;
    expect((await page.request.post("/api/auth/sign-out", { ...options, data: {} })).ok()).toBe(true);
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(origin + "/");

    const { rows: fixture } = await db.query<{ id: number; level: string }>(`
      select distinct on(level) id,level from words where level in ('B1','B2','C1','C2') order by level,id
    `);
    const ids = Object.fromEntries(fixture.map(row => [row.level, row.id]));
    const { rows: [{ words }] } = await db.query("select count(*)::int as words from words");
    expect(words).toBe(1000);
    await db.query(`
      insert into user_word_progress(user_id,word_id,attempts,correct_attempts,consecutive_correct,interval_days,
        ease_factor,first_correct_at,last_correct_at,next_review_at)
      select $1,id,3,3,3,7,2.8,now()-interval '4 days',now()-interval '1 day',now()+interval '6 days'
      from unnest($2::int[]) id
    `, [userId, [ids.B1, ids.C2]]);
    await db.query(`
      with created as (
        insert into study_sessions(user_id,word_id,level,mode,queue,started_at,expires_at,submitted_at)
        select $1,id,level,'typed_without_hints','current_level',
          now()-n*interval '1 hour',now()-n*interval '1 hour'+interval '20 seconds',now()-n*interval '1 hour'+interval '20 seconds'
        from unnest($2::int[]) with ordinality as picked(id,n) join words using(id)
        returning id,word_id,submitted_at
      )
      insert into study_attempts(session_id,user_id,word_id,answer,correct,timed_out,seconds_spent,mode,created_at)
      select id,$1,word_id,'',false,word_id=$3,20,'typed_without_hints',submitted_at from created
    `, [userId, [ids.B2, ids.C1], ids.C1]);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/aprender");
    const source = page.getByLabel("Fonte das palavras");
    await expect(source.locator("option")).toHaveText([
      "Continuar no nível atual (254)",
      "Palavras conhecidas (2)",
      "Palavras que errei (2)",
    ]);
    const otherContext = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": otherIp } });
    try {
      const otherSignup = await otherContext.request.post("/api/auth/sign-up/email", {
        headers: { origin, "x-forwarded-for": otherIp },
        data: { email: otherEmail, password, name: "Outra conta" },
      });
      expect(otherSignup.status()).toBe(200);
      const otherPage = await otherContext.newPage();
      await otherPage.goto("/aprender");
      await expect(otherPage.getByLabel("Fonte das palavras").locator("option")).toHaveText([
        "Continuar no nível atual (254)",
        "Palavras conhecidas (0)",
        "Palavras que errei (0)",
      ]);
    } finally {
      await otherContext.close();
    }
    const size = page.getByLabel("Palavras por sessão");
    const progress = page.locator(".gw-session-progress strong");
    const entry = page.getByLabel("Sua resposta");
    const submit = page.getByRole("button", { name: "Enviar resposta" });
    const skip = page.getByRole("button", { name: "Não sei", exact: true });
    const created = () => page.waitForResponse(response =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/api/study/challenges");
    const start = async (label: string) => {
      const response = created();
      await page.getByRole("button", { name: label }).click();
      const result = await response;
      expect(result.status()).toBe(200);
      return await result.json() as PublicChallenge;
    };
    const getWord = async (challenge: PublicChallenge) => {
      const { rows: [word] } = await db.query<{ id: number; word: string }>(
        "select w.id,w.word from study_sessions s join words w on w.id=s.word_id where s.id=$1 and s.user_id=$2",
        [challenge.challengeId, userId],
      );
      expect(word).toBeDefined();
      return word;
    };
    const answer = async (challenge: PublicChallenge) => {
      const { word } = await getWord(challenge);
      const revealed = new Set(challenge.prompt?.revealedLetters.map(letter => letter.position));
      await entry.fill(Array.from(word).filter((_, index) => !revealed.has(index)).join(""));
      await submit.click();
    };
    const finish = async () => {
      await expect(page.getByRole("heading", { name: "Sessão concluída" })).toBeVisible({ timeout: 12_000 });
      await page.getByRole("button", { name: "Nova sessão" }).click();
    };

    await test.step("missed words prioritize a recent error and include an older timeout across levels", async () => {
      await source.selectOption("missed_words");
      await size.selectOption("5");
      await expect(page.getByText("2 palavras disponíveis. A sessão terá 2.")).toBeVisible();
      const first = await start("Digitação sem dicas");
      expect(first).toMatchObject({ level: "B2", batch: { source: "missed_words", size: 2, position: 1 } });
      expect(first).not.toHaveProperty("prompt");
      expect((await getWord(first)).id).toBe(ids.B2);
      const following = created();
      await answer(first);
      await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
      const second: PublicChallenge = await (await following).json();
      expect(second.level).toBe("C1");
      expect((await getWord(second)).id).toBe(ids.C1);
      await expect(progress).toHaveText("2 / 2");
      await skip.click();
      await expect(page.getByText("A palavra voltará para revisão.", { exact: false })).toBeVisible();
      await finish();
      const { rows } = await db.query(`
        select word_id,consecutive_correct,extract(epoch from next_review_at-last_answered_at)::int as delay
        from user_word_progress where user_id=$1 and word_id=any($2::int[]) order by word_id
      `, [userId, [ids.B2, ids.C1]]);
      expect(rows).toEqual(expect.arrayContaining([
        { word_id: ids.B2, consecutive_correct: 1, delay: 86400 },
        { word_id: ids.C1, consecutive_correct: 0, delay: 600 },
      ]));
    });

    await test.step("known practice records a miss and a hit without demotion or rescheduling", async () => {
      const schedule = () => db.query(`
        select word_id,consecutive_correct,interval_days,ease_factor,first_correct_at,last_correct_at,next_review_at
        from user_word_progress where user_id=$1 and word_id=any($2::int[]) order by word_id
      `, [userId, [ids.B1, ids.C2]]);
      const before = (await schedule()).rows;
      await source.selectOption("known_words");
      await expect(page.getByText("2 palavras disponíveis. A sessão terá 2.")).toBeVisible();
      const first = await start("Digitação sem dicas");
      expect(first.batch).toEqual({ source: "known_words", size: 2, position: 1 });
      const following = created();
      await entry.fill("zzzz");
      await submit.click();
      await expect(page.getByText("Resposta incorreta.", { exact: true })).toBeVisible();
      await expect(page.getByText("Conhecida", { exact: true })).toBeVisible();
      const second: PublicChallenge = await (await following).json();
      expect([first.level, second.level].sort()).toEqual(["B1", "C2"]);
      expect((await getWord(first)).id).not.toBe((await getWord(second)).id);
      await answer(second);
      await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
      await finish();
      expect((await schedule()).rows).toEqual(before);
      const { rows: [{ count }] } = await db.query(`
        select count(*)::int from study_attempts a join study_sessions s on s.id=a.session_id
        where a.user_id=$1 and s.practice_source='known_words'
      `, [userId]);
      expect(count).toBe(2);
    });

    await test.step("current-level practice crosses the 80% threshold and continues at A2", async () => {
      const { rows: a1 } = await db.query<{ id: number }>("select id from words where level='A1' order by id");
      const required = getKnownWordsRequired(a1.length)!;
      expect(required).toBe(204);
      const target = a1[required - 1].id;
      await db.query(`
        insert into user_word_progress(user_id,word_id,attempts,correct_attempts,consecutive_correct)
        select $1,id,2,2,2 from unnest($2::int[]) id
      `, [userId, a1.slice(0, required - 1).map(row => row.id)]);
      await db.query(`
        insert into user_word_progress(user_id,word_id,attempts,correct_attempts,consecutive_correct,next_review_at)
        values ($1,$2,1,1,1,now()-interval '1 hour')
      `, [userId, target]);
      await page.reload();
      await size.selectOption("5");
      const first = await start("Digitação com dicas");
      expect(first).toMatchObject({ level: "A1", batch: { source: "current_level", size: 5, position: 1 } });
      expect((await getWord(first)).id).toBe(target);
      expect(first.prompt?.revealedLetters).toHaveLength(1);
      const following = created();
      await answer(first);
      await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
      const second: PublicChallenge = await (await following).json();
      expect(second).toMatchObject({ level: "A2", batch: { position: 2 } });
      for (let position = 2; position <= 5; position++) {
        await expect(progress).toHaveText(`${position} / 5`, { timeout: 12_000 });
        await skip.click();
      }
      await finish();
      await expect(source.locator("option")).toHaveText([
        "Continuar no nível atual (183)",
        "Palavras conhecidas (206)",
        "Palavras que errei (7)",
      ]);
      const { rows: levels } = await db.query(
        "select level,completed_at is not null as completed from user_level_progress where user_id=$1 order by level",
        [userId],
      );
      expect(levels).toEqual([{ level: "A1", completed: true }, { level: "A2", completed: false }]);
    });
  } finally {
    try {
      if (safe) {
        await db.query("delete from users where email in ($1,$2)", [email, otherEmail]);
        await db.query("delete from rate_limits where split_part(key,'|',1) in ($1,$2)", [ip, otherIp]);
      }
    } finally {
      await db.end();
    }
  }
});
