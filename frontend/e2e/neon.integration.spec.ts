import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "@neondatabase/serverless";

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
  const auth = "/api/auth";
  const challenges = "/api/study/challenges";

  try {
    const signup = await owner.post(`${auth}/sign-up/email`, { data: { name: "Integration fixture", email, password } });
    expect(signup.ok(), "Better Auth signup").toBe(true);
    const { user } = await signup.json();
    expect((await owner.post(`${auth}/sign-out`, { data: {} })).ok()).toBe(true);
    expect((await owner.post(challenges, { data: { mode: "typed_without_hints" } })).status()).toBe(401);
    expect((await owner.post(`${auth}/sign-in/email`, { data: { email, password } })).ok()).toBe(true);
    expect((await (await owner.get(`${auth}/get-session`)).json()).user.id).toBe(user.id);
    expect((await other.post(`${auth}/sign-up/email`, {
      data: { name: "Isolation fixture", email: `guessword-test-${randomUUID()}@example.com`, password },
    })).ok()).toBe(true);
    expect((await owner.post(challenges, {
      data: { mode: "typed_without_hints", user_id: "forged", level: "C2" },
    })).status()).toBe(400);
    const created = await owner.post(challenges, { data: { mode: "typed_without_hints" } });
    expect(created.ok()).toBe(true);
    const challenge = await created.json();
    expect(Object.keys(challenge).sort()).toEqual([
      "challengeId", "expiresAt", "level", "mode", "queue", "startedAt", "timerSeconds",
    ]);
    const { rows: [word] } = await database.query(
      "select w.word, s.word_id from study_sessions s join words w on w.id = s.word_id where s.id = $1 and s.user_id = $2",
      [challenge.challengeId, user.id],
    );
    expect(word).toBeDefined();
    const submit = `${challenges}/${challenge.challengeId}/submit`;
    expect((await other.post(submit, { data: { answer: "" } })).status()).toBe(404);
    const copies = await Promise.all([
      owner.post(submit, { data: { answer: word.word } }),
      owner.post(submit, { data: { answer: word.word } }),
    ]);
    for (const copy of copies) expect(copy.ok()).toBe(true);
    const [first, second] = await Promise.all(copies.map((copy) => copy.json()));
    expect(second.attemptId).toBe(first.attemptId);
    expect(first).toMatchObject({ correct: true, progress: { attempts: 1, consecutiveCorrect: 1, known: false } });
    const { rows: [stored] } = await database.query(
      "select attempts, next_review_at from user_word_progress where user_id = $1 and word_id = $2",
      [user.id, word.word_id],
    );
    expect(stored.attempts).toBe(1);
    expect(stored.next_review_at).toBeTruthy();
  } finally {
    await Promise.all([owner.dispose(), other.dispose(), database.end()]);
  }
});
