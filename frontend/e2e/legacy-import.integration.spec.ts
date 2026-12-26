import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import legacyStorage from "./support/legacy-storage.json";
import { cleanUp, developmentDatabase, device, register } from "./support/account";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the development branch");

const stateKey = `guessword-study-state-v1-${legacyStorage["guessword-client-id"]}`;
const wordProgress = JSON.parse(legacyStorage[stateKey as keyof typeof legacyStorage]).wordProgress as Record<string, object>;
const word = (correct: number, incorrect: number, streak = correct) => ({
  attempts: correct + incorrect, correctAttempts: correct, incorrectAttempts: incorrect, streakCorrect: streak,
  intervalDays: 3, easeFactor: 2.7, lastAnsweredAt: "2026-06-22T15:00:00.000Z", nextReviewAt: "2026-06-25T15:00:00.000Z",
});
const legacyKeys = (page: Page) => page.evaluate(() => Object.fromEntries(
  Object.entries(localStorage).filter(([key]) => key !== "guessword-import-seen")));
type Db = Awaited<ReturnType<typeof developmentDatabase>>;
const stored = async (db: Db, userId: string) => (await db.query(
  "select word_id, attempts, correct_attempts, incorrect_attempts, consecutive_correct, next_review_at, is_favorite from user_word_progress where user_id=$1 order by word_id", [userId])).rows;

test("offers the progress of this browser, imports it once and leaves the original untouched", async ({ browser, baseURL }) => {
  const db = await developmentDatabase();
  const account = await register(browser, baseURL!);
  try {
    const page = await account.context.newPage();
    const visitor = await device(browser, baseURL!);
    const outside = await visitor.context.newPage();
    for (const target of [outside, page]) {
      await target.goto("/api/health");
      await target.evaluate(data => Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, value)), legacyStorage);
    }
    await outside.goto("/login");
    await expect(outside.getByText("Encontramos 8 palavras estudadas")).toBeVisible();
    const [file] = await Promise.all([outside.waitForEvent("download"), outside.getByRole("button", { name: "Baixar uma cópia" }).click()]);
    const text = readFileSync((await file.path())!, "utf8");
    expect(text).not.toContain("token-ficticio");
    expect(text).not.toContain("pessoa@example.com");

    await page.goto("/");
    await page.getByRole("link", { name: "Conferir e importar" }).click();
    await page.getByRole("button", { name: "Conferir importação" }).click();
    await expect(page.getByTestId("import-report")).toContainText("8 palavras, com 18 respostas e 13 acertos");
    // Leaving here must not change anything, neither in the account nor in the browser.
    await page.reload();
    expect(await stored(db, account.id)).toEqual([]);
    expect(await legacyKeys(page)).toEqual(legacyStorage);

    await page.getByRole("button", { name: "Conferir importação" }).click();
    await page.getByRole("button", { name: "Importar 8 palavras" }).click();
    await expect(page.getByText("Importação concluída: 8 palavras atualizadas")).toBeVisible();
    const imported = await stored(db, account.id);
    expect(imported.map(row => [row.word_id, row.correct_attempts, row.incorrect_attempts, row.consecutive_correct])).toEqual([
      [1, 1, 0, 1], [2, 2, 0, 2], [3, 0, 1, 0], [4, 3, 1, 1], [5, 3, 0, 3], [106, 1, 1, 0], [210, 2, 2, 2], [600, 1, 0, 1]]);

    await page.goto("/progresso");
    await expect(page.locator(".gw-metric").filter({ hasText: "Tentativas" })).toContainText("18");
    await expect(page.getByText("18 tentativas importadas da primeira versão")).toBeVisible();
    await page.goto("/aprender");
    await expect(page.locator("body")).toContainText("Aprender");
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
    await expect(page.getByText("Seu progresso anterior está neste navegador")).toHaveCount(0);

    // Again, from the file, in another browser.
    await outside.close();
    await page.goto("/importar");
    await page.getByLabel("Importar de um arquivo JSON").setInputFiles({ name: "progresso.json", mimeType: "application/json", buffer: Buffer.from(text) });
    const fromFile = page.getByRole("region", { name: "Progresso do arquivo" });
    await fromFile.getByRole("button", { name: "Conferir importação" }).click();
    await expect(fromFile).toContainText("Não há nada novo para importar.");
    await page.getByLabel("Importar de um arquivo JSON").setInputFiles({ name: "outro.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
    await expect(page.getByText("Este arquivo não é um progresso da primeira versão")).toBeVisible();
    expect(await stored(db, account.id)).toEqual(imported);

    // Signing out, signing in and reloading never write to the old keys.
    await page.goto("/configuracoes");
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await page.waitForURL("**/login");
    await page.reload();
    expect(await legacyKeys(page)).toEqual(legacyStorage);
  } finally { await cleanUp(db, [account], [account.context]); }
});

test("adds to what the account already has, exactly once, and only for its owner", async ({ browser, baseURL }) => {
  const db = await developmentDatabase();
  const account = await register(browser, baseURL!);
  const other = await register(browser, baseURL!);
  const send = (body: object, client = account) => client.post("/api/progress/import", body);
  try {
    const challenge = await (await account.post("/api/study/challenges", { mode: "typed_without_hints" })).json();
    expect((await account.post(`/api/study/challenges/${challenge.challengeId}/submit`, { answer: "zzz" })).status()).toBe(200);
    const [before] = await stored(db, account.id);
    // The word answered here can be one that the first version did not have, so point the answer to word 7.
    await db.query("update study_attempts set word_id=7 where user_id=$1", [account.id]);
    await db.query("update user_word_progress set word_id=7, is_favorite=true where user_id=$1", [account.id]);

    const data = { "7": word(4, 1), "8": word(2, 0), "601": word(1, 0), "9": { broken: true } };
    expect(await (await send({ wordProgress: data, apply: false })).json())
      .toEqual({ applied: false, found: 2, imported: 2, present: 0, attempts: 7, correct: 6, known: 1, unknown: 1, invalid: 1 });
    expect(await stored(db, account.id)).toHaveLength(1);

    const results = await Promise.all([1, 2, 3].map(async () => (await send({ wordProgress: data, apply: true })).json()));
    expect(results.map(result => result.imported).sort()).toEqual([0, 0, 2]);
    const after = await stored(db, account.id);
    expect(after).toHaveLength(2);
    expect(after[0]).toMatchObject({ word_id: 7, attempts: 6, correct_attempts: 4, incorrect_attempts: 2, consecutive_correct: 0, is_favorite: true });
    expect(after[0].next_review_at).toEqual(before.next_review_at);
    expect(after[1]).toMatchObject({ word_id: 8, attempts: 2, consecutive_correct: 2, is_favorite: false });
    // Imported mistakes can be practised, although they have no dated answer.
    await send({ wordProgress: { "11": word(0, 2) }, apply: true });
    const missed = await account.post("/api/study/challenges", { mode: "typed_without_hints", queue: "current_level", source: "missed_words", size: 5, position: 1, batchId: crypto.randomUUID() });
    expect((await missed.json()).batch).toMatchObject({ size: 2, source: "missed_words" });

    expect(await stored(db, other.id)).toEqual([]);
    const visitor = await device(browser, baseURL!);
    expect((await visitor.post("/api/progress/import", { wordProgress, apply: true })).status()).toBe(401);
    expect((await visitor.context.request.get("/api/account/export")).status()).toBe(401);
    await visitor.context.close();
    expect((await account.post("/api/progress/import", { wordProgress, apply: true }, "https://example.invalid")).status()).toBe(403);
    for (const body of [{}, { wordProgress }, { wordProgress: [], apply: true }, { wordProgress, apply: "yes" }, { wordProgress, apply: true, userId: other.id }]) {
      expect((await send(body)).status()).toBe(400);
    }
    expect((await send({ wordProgress: { x: "a".repeat(1_000_001) }, apply: true })).status()).toBe(413);
    expect((await stored(db, account.id)).slice(0, 2)).toEqual(after);

    const download = await account.context.request.get("/api/account/export");
    expect(download.headers()["cache-control"]).toBe("no-store");
    const mine = await download.json();
    expect(mine.account.email).toBe(account.email);
    expect([mine.words.length, mine.answers.length]).toEqual([3, 1]);
    const { rows: [secrets] } = await db.query("select a.password, s.token from accounts a join sessions s using (user_id) where user_id=$1", [account.id]);
    expect(JSON.stringify(mine)).not.toContain(secrets.password);
    expect(JSON.stringify(mine)).not.toContain(secrets.token);
    expect(JSON.stringify(mine)).not.toContain(other.email);
  } finally { await cleanUp(db, [account, other], [account.context, other.context]); }
});
