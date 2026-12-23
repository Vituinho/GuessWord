import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";
import { getKnownWordsRequired } from "../src/domain/vocabulary/levels";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires an explicitly selected Neon development database");

test("persists authenticated study and deduplicates concurrent submissions", async ({ playwright, baseURL }) => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).hostname.endsWith(".neon.tech")) {
    throw new Error("Set DATABASE_URL to the isolated Neon development endpoint.");
  }

  const database = new Pool({ connectionString });
  const headers = { Origin: new URL(baseURL!).origin };
  const owner = await playwright.request.newContext({ baseURL, extraHTTPHeaders: headers });
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: headers });
  const password = randomUUID();
  const email = `guessword-test-${randomUUID()}@example.com`;
  const otherEmail = `guessword-test-${randomUUID()}@example.com`;
  const auth = "/api/auth";
  const challenges = "/api/study/challenges";

  let safeTarget = false;
  test.setTimeout(180_000);
  try {
    const { rows: [target] } = await database.query(
      "select current_database()='neondb' and current_setting('neon.branch_id',true)=$1 as expected",
      ["br-holy-shape-b6jokil2"],
    );
    expect(target.expected).toBe(true);
    safeTarget = true;
    const signup = await owner.post(`${auth}/sign-up/email`, { data: { name: "Integration fixture", email, password } });
    expect(signup.ok(), "Better Auth signup").toBe(true);
    const { user } = await signup.json();
    expect((await owner.post(`${auth}/sign-out`, { data: {} })).ok()).toBe(true);
    expect((await owner.post(challenges, { data: { mode: "typed_without_hints" } })).status()).toBe(401);
    expect((await owner.post(`${auth}/sign-in/email`, { data: { email, password } })).ok()).toBe(true);
    expect((await (await owner.get(`${auth}/get-session`)).json()).user.id).toBe(user.id);
    expect((await other.post(`${auth}/sign-up/email`, {
      data: { name: "Isolation fixture", email: otherEmail, password },
    })).ok()).toBe(true);
    expect((await owner.post(challenges, {
      data: { mode: "typed_without_hints", user_id: "forged", level: "C2" },
    })).status()).toBe(400);
    const created = await owner.post(challenges, { data: { mode: "typed_without_hints" } });
    expect(created.ok()).toBe(true);
    const challenge = await created.json();
    expect(challenge.level).toBe("A1");
    expect(Object.keys(challenge).sort()).toEqual([
      "challengeId", "expiresAt", "level", "mode", "queue", "startedAt", "timerSeconds",
    ]);
    const { rows: [word] } = await database.query(
      "select w.word, s.word_id from study_sessions s join words w on w.id = s.word_id where s.id = $1 and s.user_id = $2",
      [challenge.challengeId, user.id],
    );
    expect(word).toBeDefined();
    const submit = `${challenges}/${challenge.challengeId}/submit`;
    expect((await owner.post(`${challenges}/${challenge.challengeId}/hint`)).status()).toBe(409);
    expect((await other.post(submit, { data: { answer: "" } })).status()).toBe(404);
    const copies = await Promise.all([
      owner.post(submit, { data: { answer: word.word } }),
      owner.post(submit, { data: { answer: word.word } }),
    ]);
    for (const copy of copies) expect(copy.ok()).toBe(true);
    const [first, second] = await Promise.all(copies.map((copy) => copy.json()));
    expect(first.answer).toBe(word.word);
    expect(second.answer).toBe(first.answer);
    expect(second.attemptId).toBe(first.attemptId);
    expect(first).toMatchObject({ correct: true, progress: { attempts: 1, consecutiveCorrect: 1, known: false } });
    const { rows: [stored] } = await database.query(
      "select attempts, next_review_at from user_word_progress where user_id = $1 and word_id = $2",
      [user.id, word.word_id],
    );
    expect(stored.attempts).toBe(1);
    expect(stored.next_review_at).toBeTruthy();

    const fixture = async (wordId: number, expired = false) => {
      const id = randomUUID();
      await database.query(
        `insert into study_sessions (id,user_id,word_id,level,mode,queue,started_at,expires_at)
         select $1,$2,id,level,'typed_without_hints','current_level',
         now() - interval '1 minute', now() + $4 * interval '1 minute' from words where id=$3`,
        [id, user.id, wordId, expired ? -1 : 1],
      );
      return id;
    };
    const submitFixture = async (id: string, answer: string) => {
      const response = await owner.post(`${challenges}/${id}/submit`, { data: { answer } });
      expect(response.status()).toBe(200);
      return response.json();
    };
    await test.step("known, error, recovery and review intervals", async () => {
      const cases = [
        { answer: word.word, streak: 2, known: true, days: 3 },
        { answer: "", streak: 0, known: false, days: 0 },
        { answer: word.word, streak: 1, known: false, days: 1 },
        { answer: word.word, streak: 2, known: true, days: 3 },
      ];
      for (const item of cases) {
        const feedback = await submitFixture(await fixture(word.word_id), item.answer);
        expect(feedback.progress).toMatchObject({ consecutiveCorrect: item.streak, known: item.known });
        const { rows: [progress] } = await database.query(
          "select extract(epoch from next_review_at-last_answered_at)::int as delay from user_word_progress where user_id=$1 and word_id=$2",
          [user.id, word.word_id],
        );
        expect(progress.delay).toBe(item.days ? item.days * 86400 : 600);
      }
      const { rows } = await database.query("select correct from study_attempts where user_id=$1 and word_id=$2 order by created_at", [user.id, word.word_id]);
      expect(rows.map(row => row.correct)).toEqual([true, true, false, true, true]);
    });
    await test.step("timeout retry, uniqueness and rollback", async () => {
      const id = await fixture(word.word_id, true);
      const a = await submitFixture(id, word.word);
      const b = await submitFixture(id, word.word);
      expect(a).toMatchObject({ timedOut: true, correct: false });
      expect(b.attemptId).toBe(a.attemptId);
      const tx = await database.connect();
      try {
        await tx.query("begin");
        await tx.query("update user_word_progress set is_favorite=true where user_id=$1 and word_id=$2", [user.id, word.word_id]);
        await expect(tx.query(
          `insert into study_attempts (session_id,user_id,word_id,answer,correct,seconds_spent,mode)
           select session_id,user_id,word_id,answer,correct,seconds_spent,mode from study_attempts where id=$1`, [a.attemptId],
        )).rejects.toMatchObject({ code: "23505" });
      } finally {
        try { await tx.query("rollback"); } finally { tx.release(); }
      }
      expect((await database.query("select is_favorite from user_word_progress where user_id=$1 and word_id=$2", [user.id, word.word_id])).rows[0].is_favorite).toBe(false);
    });
    await test.step("hint payload and account isolation", async () => {
      const response = await owner.post(challenges, { data: { mode: "typed_with_hints" } });
      expect(response.status()).toBe(200);
      const hinted = await response.json();
      expect(Object.keys(hinted).sort()).toEqual([...Object.keys(challenge), "prompt"].sort());
      expect(Object.keys(hinted.prompt).sort()).toEqual(["definitionPt", "revealedLetters", "wordLength"]);
      const hintUrl = `${challenges}/${hinted.challengeId}/hint`;
      expect((await other.post(hintUrl)).status()).toBe(404);
      expect((await owner.post(hintUrl)).status()).toBe(425);
      const { rows: [target] } = await database.query(
        "select w.word from words w join study_sessions s on s.word_id=w.id where s.id=$1 and s.user_id=$2",
        [hinted.challengeId, user.id],
      );
      // Move the application timestamp so the test does not depend on the Neon clock.
      const earlierStart = new Date(Date.parse(hinted.startedAt) - 11_000);
      await database.query("update study_sessions set started_at=$3 where id=$1 and user_id=$2", [
        hinted.challengeId, user.id, earlierStart.toISOString(),
      ]);
      const hint = await owner.post(hintUrl);
      expect(hint.status()).toBe(200);
      expect(await hint.json()).toEqual({
        hint: Array.from(target.word).length > 2 ? { position: 1, letter: Array.from(target.word)[1] } : null,
      });
      expect(await submitFixture(hinted.challengeId, target.word)).toMatchObject({ correct: true });
    });
    await test.step("concurrent challenges update the same word without losing a count", async () => {
      const ids = await Promise.all([fixture(word.word_id), fixture(word.word_id)]);
      const results = await Promise.all(ids.map(id => submitFixture(id, word.word)));
      expect(new Set(results.map(result => result.attemptId)).size).toBe(2);
      expect(results.map(result => result.progress.consecutiveCorrect).sort()).toEqual([1, 2]);
      expect(results.map(result => result.progress.attempts).sort()).toEqual([7, 8]);
    });
    const { rows: [catalog] } = await database.query("select count(*)::int as total from words where level='A1'");
    const required = getKnownWordsRequired(catalog.total)!;
    await test.step("parallel words unlock A2 once and a later error cannot relock it", async () => {
      const { rows: candidates } = await database.query("select id,word from words where level='A1' and id<>$1 order by id limit $2", [word.word_id, required + 1]);
      await database.query(
        `insert into user_word_progress (user_id,word_id,attempts,correct_attempts,consecutive_correct)
         select $1,id,2,2,2 from words where id=any($2::int[])
         on conflict (user_id,word_id) do update set attempts=2,correct_attempts=2,incorrect_attempts=0,consecutive_correct=2`,
        [user.id, candidates.slice(0, required - 1).map(row => row.id)],
      );
      await database.query("update user_word_progress set consecutive_correct=0 where user_id=$1 and word_id=$2", [user.id, word.word_id]);
      const edge = candidates.slice(required - 1);
      await database.query(
        "insert into user_word_progress (user_id,word_id,attempts,correct_attempts,consecutive_correct) select $1,id,1,1,1 from words where id=any($2::int[]) on conflict (user_id,word_id) do update set consecutive_correct=1",
        [user.id, edge.map(row => row.id)],
      );
      const ids = await Promise.all(edge.map(row => fixture(row.id)));
      const results = await Promise.all(ids.map((id, i) => submitFixture(id, edge[i].word)));
      expect(results.every(result => result.correct && result.progress.known && result.currentLevel === "A2")).toBe(true);
      expect(new Set(results.map(result => result.attemptId)).size).toBe(2);
      for (const row of edge) expect((await submitFixture(await fixture(row.id), "")).currentLevel).toBe("A2");
      const { rows: levels } = await database.query("select level,completed_at is not null as completed from user_level_progress where user_id=$1 order by level", [user.id]);
      expect(levels).toEqual([{level:"A1",completed:true},{level:"A2",completed:false}]);
    });
    await test.step("authenticated vocabulary, progress, history, favorites and private lists", async () => {
        const root = "/api/vocabulary";
        const library = await owner.get(`${root}?limit=2`);
        expect(library.status()).toBe(200);
        const { items: current, nextOffset } = await library.json();
        expect(nextOffset).toBe(2);
        expect(current.map((item: { level: string }) => item.level)).toEqual(["A2", "A2"]);
        expect((await owner.get(`${root}?level=C2`)).status()).toBe(400);
        const first = current[0];
        const filter = new URLSearchParams({ search: first.word });
        if (first.partOfSpeech) filter.set("partOfSpeech", first.partOfSpeech);
        expect((await (await owner.get(`${root}?${filter}`)).json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: first.id })]));

        await database.query("update user_word_progress set next_review_at=now()-interval '1 minute' where user_id=$1 and word_id=$2", [user.id, word.word_id]);
        const progress = await (await owner.get(`${root}/progress`)).json();
        expect(progress).toMatchObject({ currentLevel: "A2", totals: { total: 1000, pendingReviews: 1 } });
        expect(progress.byLevel).toHaveLength(6);
        expect(progress.totals.studied).toBeGreaterThanOrEqual(required + 1);
        expect((await (await owner.get(`${root}?view=due`)).json()).items).toEqual([
          expect.objectContaining({ id: word.word_id }),
        ]);
        expect(progress.totals.accuracy).toBe(progress.totals.correct / progress.totals.attempts);
        expect((await (await other.get(`${root}/progress`)).json()).totals).toMatchObject({ studied: 0, known: 0, lost: 0, attempts: 0, accuracy: null });
        expect((await other.get(`${root}/progress?userId=${user.id}`)).status()).toBe(400);
        expect((await (await other.get(`${root}/words/${word.word_id}`)).json()).progress.attempts).toBe(0);
        expect((await (await owner.get(`${root}/words/${word.word_id}`)).json()).progress.attempts).toBeGreaterThan(0);
        expect((await (await owner.get(`${root}?view=known`)).json()).items.length).toBeGreaterThan(0);
        expect((await (await owner.get(`${root}?view=lost`)).json()).items.length).toBeGreaterThan(0);
        expect(await (await owner.get(`${root}?view=mastered`)).json()).toEqual({ items: [], nextOffset: null, available: false });

        const history = await (await owner.get(`${root}/history?limit=1`)).json();
        const next = await (await owner.get(`${root}/history?limit=1&offset=${history.nextOffset}`)).json();
        const oldest = await (await owner.get(`${root}/history?limit=1&order=asc`)).json();
        expect(history.nextOffset).toBe(1);
        expect(next.items[0].id).not.toBe(history.items[0].id);
        expect(history.items[0].createdAt >= next.items[0].createdAt).toBe(true);
        expect(oldest.items[0].createdAt < history.items[0].createdAt).toBe(true);
        expect((await (await other.get(`${root}/history`)).json()).items).toEqual([]);

        const favorite = `${root}/favorites/${first.id}`;
        expect((await owner.put(favorite, { headers: { Origin: "https://example.invalid" } })).status()).toBe(403);
        for (const response of await Promise.all([owner.put(favorite), owner.put(favorite)])) expect(response.status()).toBe(200);
        expect((await (await owner.get(`${root}?view=favorites`)).json()).items).toHaveLength(1);
        expect((await (await other.get(`${root}?view=favorites`)).json()).items).toEqual([]);
        expect((await other.delete(favorite)).status()).toBe(200);
        const details = await (await owner.get(`${root}/words/${first.id}`)).json();
        expect(details.progress).toMatchObject({ isFavorite: true, attempts: 0, known: false, lost: false });
        expect(details).not.toHaveProperty("sourceRecord");
        expect((await owner.delete(favorite)).status()).toBe(200);
        expect((await (await owner.get(`${root}?view=favorites`)).json()).items).toEqual([]);

        const created = await owner.post(`${root}/lists`, { data: { name: "Private", description: "Draft" } });
        expect(created.status()).toBe(201);
        const list = `${root}/lists/${(await created.json()).id}`;
        const fields = { data: { name: "Updated", description: "Private notes" } };
        expect((await owner.patch(list, fields)).status()).toBe(200);
        const item = `${list}/${word.word_id}`;
        for (const response of await Promise.all([owner.put(item), owner.put(item)])) expect(response.status()).toBe(200);
        const result = await (await owner.get(list)).json();
        expect(result).toMatchObject({ name: "Updated", description: "Private notes", progress: { words: 1, studied: 1 } });
        expect(result.items).toHaveLength(1);
        expect((await (await owner.get(`${root}/lists`)).json()).items).toHaveLength(1);
        expect((await (await other.get(`${root}/lists`)).json()).items).toEqual([]);
        for (const response of await Promise.all([
          other.get(list), other.patch(list, fields), other.put(item), other.delete(item), other.delete(list),
        ])) expect(response.status()).toBe(404);
        expect((await (await owner.get(list)).json()).items).toHaveLength(1);
        expect((await owner.delete(item)).status()).toBe(200);
        expect((await (await owner.get(list)).json()).progress.words).toBe(0);
        expect((await owner.delete(list)).status()).toBe(200);
        expect((await owner.get(list)).status()).toBe(404);
    });
    await test.step("current-level selection reads the editorial catalog for every remaining CEFR level", async () => {
      for (const [level, previous] of [["A2", null], ["B1", "A2"], ["B2", "B1"], ["C1", "B2"], ["C2", "C1"]] as const) {
        if (previous) {
          await database.query("update user_level_progress set completed_at=now() where user_id=$1 and level=$2", [user.id, previous]);
          await database.query("insert into user_level_progress(user_id,level,unlocked_at) values($1,$2,now())", [user.id, level]);
        }
        const response = await owner.post(challenges, { data: { mode: "typed_without_hints" } });
        expect(response.status()).toBe(200);
        const challenge = await response.json();
        expect(challenge.level).toBe(level);
        const { rows: [selected] } = await database.query(
          "select w.word, w.level, w.metadata->'curation'->>'catalogVersion' as catalog from study_sessions s join words w on w.id=s.word_id where s.id=$1 and s.user_id=$2",
          [challenge.challengeId, user.id],
        );
        expect(selected).toMatchObject({ level, catalog: "guessword-editorial-1000" });
        expect(await submitFixture(challenge.challengeId, selected.word)).toMatchObject({ correct: true });
      }
    });
    await test.step("expired database session is rejected", async () => {
      await database.query("update sessions set expires_at=now()-interval '1 minute' where user_id=$1", [user.id]);
      expect((await owner.post(challenges, { data: { mode: "typed_without_hints" } })).status()).toBe(401);
    });
  } finally {
    try {
      if (safeTarget) {
        await database.query("delete from users where email in ($1,$2)", [email, otherEmail]);
        const { rows: [remaining] } = await database.query("select count(*)::int as total from users where email in ($1,$2)", [email, otherEmail]);
        expect(remaining.total).toBe(0);
      }
    } finally {
      await Promise.all([owner.dispose(), other.dispose(), database.end()]);
    }
  }
});
