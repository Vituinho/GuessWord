import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";
import { getKnownWordsRequired } from "../src/domain/vocabulary/levels";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires development Neon");

test("private analytics match recorded history across periods and filters", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).hostname.endsWith(".neon.tech")) throw new Error("Expected development Neon");
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 });
  const emails = [0, 1].map(() => `guessword-test-${randomUUID()}@example.com`);
  const second = await browser.newPage();
  let safe = false;
  try {
    const { rows: [branch] } = await pool.query("select current_database()='neondb' and current_setting('neon.branch_id',true)=$1 as ok", ["br-holy-shape-b6jokil2"]);
    expect(branch.ok).toBe(true);
    safe = true;
    const base = "http://127.0.0.1:3100";
    for (const [i, client] of [page, second].entries()) {
      const signup = await client.request.post(`${base}/api/auth/sign-up/email`, {
        headers: { origin: base }, data: { email: emails[i], name: "Analytics fixture", password: randomUUID() },
      });
      expect(signup.status()).toBe(200);
    }
    const { rows: [owner] } = await pool.query("select id from users where email=$1", [emails[0]]);
    const { rows: [first] } = await pool.query("select id,word from words where level='A1' order by id limit 1");
    const { rows: [old] } = await pool.query(
      "select id,word,metadata->'curation'->>'historicalLevel' as historical from words where id<>$1 and level='A1' and metadata->'curation'->>'historicalLevel'='A2' order by id limit 1",
      [first.id],
    );
    const { rows: [a1] } = await pool.query("select count(*)::int as total from words where level='A1'");
    const { rows: [days] } = await pool.query(`
      select to_char((now() at time zone 'America/Sao_Paulo')::date-3,'DD/MM/YYYY') as recent,
             to_char((now() at time zone 'America/Sao_Paulo')::date-10,'DD/MM/YYYY') as older
    `);
    await pool.query(`
      with seed as (
        select i, gen_random_uuid() as id, case when i=22 then $3::int else $2::int end as word_id,
          (((now() at time zone 'America/Sao_Paulo')::date - case when i=22 then 9 else 2 end)
           + interval '1 hour' + i * interval '1 second') at time zone 'UTC' as at
        from generate_series(1,22) i
      ), challenges as (
        insert into study_sessions(id,user_id,word_id,level,mode,queue,started_at,expires_at,submitted_at)
        select id,$1,word_id,case when i=22 then $4::cefr_level else 'A1'::cefr_level end,'typed_with_hints',
          case when i=22 then 'due_reviews'::study_queue else 'current_level'::study_queue end,
          at - interval '5 seconds',at+interval '15 seconds',at from seed
        returning id
      )
      insert into study_attempts(session_id,user_id,word_id,answer,correct,seconds_spent,mode,created_at)
      select seed.id,$1,word_id,case when i=22 then 'isolated-analytics-answer' else 'answer' end,
        i not in (1,22),5,'typed_with_hints',at from seed join challenges using(id)
    `, [owner.id, first.id, old.id, old.historical]);
    await pool.query(`
      insert into user_word_progress(user_id,word_id,attempts,correct_attempts,incorrect_attempts,consecutive_correct,last_answered_at,next_review_at)
      select $1, word_id,count(*)::int,count(*) filter(where correct)::int,count(*) filter(where not correct)::int,
        case when word_id=$2 then 20 else 0 end,max(created_at),case when word_id=$2 then now()+interval '1 day' else now()-interval '1 day' end
      from study_attempts where user_id=$1 group by word_id
    `, [owner.id, first.id]);
    await pool.query("update user_word_progress set is_favorite=true where user_id=$1 and word_id=$2", [owner.id, first.id]);
    await pool.query("insert into user_level_progress(user_id,level,unlocked_at) values ($1,'A1',now()) on conflict do nothing", [owner.id]);
    await pool.query(`
      with list as (insert into vocabulary_lists(user_id,name) values ($1,'Private catalog fixture') returning id)
      insert into vocabulary_list_items(list_id,word_id) select id,$2 from list
    `, [owner.id, first.id]);
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--import", "tsx", "src/server/db/seed.ts", "--editorial-verify",
    ], { timeout: 45_000 });
    const publication = JSON.parse(stdout);
    expect(publication).toMatchObject({ plannedInserts: 0, plannedUpdates: 0, unchanged: 1000, verified: 1000 });
    expect(publication.before.favorites).toBeGreaterThan(0);
    for (const table of ["study_sessions", "study_attempts", "user_word_progress", "user_level_progress", "vocabulary_lists", "vocabulary_list_items"]) {
      expect(publication.before.tables[table][0], table).toBeGreaterThan(0);
    }

    await page.goto("/");
    const dashboard = page.getByRole("region", { name: "Progresso geral" });
    await expect(dashboard.getByText("22", { exact: true })).toBeVisible();
    await expect(dashboard.getByText(`1 de ${publication.verified}`, { exact: true })).toBeVisible();
    await dashboard.getByText("Progresso por nível", { exact: true }).click();
    await expect(dashboard.getByRole("row", { name: /^A1 1 de/ })).toContainText("Atual");
    await expect(page.getByRole("region", { name: "Minhas listas" }).getByRole("link", { name: "Private catalog fixture" })).toBeVisible();
    await second.goto("/");
    await expect(second.getByRole("region", { name: "Minhas listas" }).getByRole("link", { name: "Private catalog fixture" })).toHaveCount(0);

    const response = await page.goto("/progresso?period=7");
    expect(response?.headers()["cache-control"]).toMatch(/private|no-store/);
    await expect(page.getByRole("heading", { name: "Meu progresso" })).toBeVisible();
    const summary = page.getByLabel("Resumo geral");
    for (const [label, value] of [["Palavras estudadas", "2"], ["Conhecidas", "1"], ["Perdidas", "1"], ["Tentativas", "22"], ["Dias estudados", "2"], ["Revisões pendentes", "1"]]) {
      await expect(summary.locator("div").filter({ hasText: label }).locator("dd")).toHaveText(value);
    }
    await expect(page.getByText(`Faltam ${getKnownWordsRequired(a1.total)! - 1} para desbloquear A2.`, { exact: false })).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`A1 ${a1.total} 2 1`) })).toContainText("Atual");
    await expect(page.getByTestId("period-attempts")).toHaveText("21 tentativas");
    await page.getByText("Consultar dados diários", { exact: true }).click();
    const daily = page.locator(".gw-chart-data");
    await expect(daily.getByRole("row").filter({ hasText: days.recent })).toContainText("21");
    await expect(daily.getByRole("row").filter({ hasText: days.older })).toHaveCount(0);
    await expect(daily.locator("tbody tr")).toHaveCount(7);
    await page.getByRole("link", { name: "30 dias", exact: true }).click();
    await expect(page.getByTestId("period-attempts")).toHaveText("22 tentativas");
    await expect(page.getByRole("row", { name: /^Revisão 1 0 1/ })).toBeVisible();
    const history = page.locator("#historico");
    await expect(history.locator("tbody tr")).toHaveCount(20);
    await history.getByRole("link", { name: "Próxima" }).click();
    await expect(history.locator("tbody tr")).toHaveCount(2);
    await history.getByLabel("Buscar no histórico").fill(old.word);
    await history.getByLabel("Modalidade").selectOption("review");
    await history.getByLabel("Resultado").selectOption("incorrect");
    await history.getByLabel("Nível").selectOption(old.historical);
    await history.getByRole("button", { name: "Filtrar histórico" }).click();
    await expect(history.locator("tbody tr")).toHaveCount(1);
    await expect(history.getByText("isolated-analytics-answer")).toBeVisible();
    await expect(page.getByTestId("period-attempts")).toHaveText("22 tentativas");
    await second.goto(`/progresso?period=all&userId=${owner.id}`);
    await expect(second.getByText("Sem tentativas neste período")).toBeVisible();
    await expect(second.getByText("isolated-analytics-answer")).toHaveCount(0);
    await expect(second.getByLabel("Resumo geral").locator("div").filter({ hasText: "Tentativas" }).locator("dd")).toHaveText("0");

    // Answers three days ago and ten days ago: no streak now. Then yesterday, and three days in a row before the first.
    const week = page.getByRole("region", { name: "Prática de hoje" });
    const answerOn = (daysAgo: number[]) => pool.query(`
      with seed as (select gen_random_uuid() as id, (((now() at time zone 'America/Sao_Paulo')::date - ago) + interval '30 seconds')
        at time zone 'America/Sao_Paulo' as at from unnest($3::int[]) ago),
      challenges as (insert into study_sessions(id,user_id,word_id,level,mode,queue,started_at,expires_at,submitted_at)
        select id,$1,$2,'A1','typed_with_hints','current_level',at,at+interval '20 seconds',at from seed returning id)
      insert into study_attempts(session_id,user_id,word_id,answer,correct,seconds_spent,mode,created_at)
      select id,$1,$2,'answer',true,5,'typed_with_hints',at from seed join challenges using(id)`, [owner.id, first.id, daysAgo]);
    for (const [added, text] of [[[], "Sequência atual: 0 dias · Melhor: 1 dia"], [[1], "Sequência atual: 1 dia · Melhor: 1 dia"], [[0], "Sequência atual: 2 dias · Melhor: 2 dias"], [[4, 5], "Sequência atual: 2 dias · Melhor: 3 dias"], [[2], "Sequência atual: 6 dias · Melhor: 6 dias"]] as const) {
      await answerOn([...added]);
      await page.goto("/");
      await expect(week).toContainText(text);
    }
  } finally {
    try { if (safe) await pool.query("delete from users where email in ($1,$2)", emails); }
    finally { await second.close(); await pool.end(); }
  }
});
