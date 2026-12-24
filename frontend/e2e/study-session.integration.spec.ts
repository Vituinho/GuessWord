import { randomBytes, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires verified development Neon for the account");

test("runs all five session sizes through the integrated Neon catalog", async ({ page, baseURL }) => {
  test.setTimeout(420_000);
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).hostname.endsWith(".neon.tech")) throw Error("Expected Neon development URL");
  const sql = neon(url);
  const [target] = await sql`select current_database()='neondb' and current_setting('neon.branch_id',true)='br-holy-shape-b6jokil2' as ok`;
  expect(target.ok).toBe(true);
  const distribution = await sql`select level, count(*)::int as count from words group by level order by level`;
  expect(distribution.map(row => [row.level, row.count])).toEqual([
    ["A1", 254], ["A2", 183], ["B1", 167], ["B2", 166], ["C1", 135], ["C2", 95],
  ]);
  const [catalog] = await sql`select count(distinct id)::int as ids, count(distinct word_key)::int as keys,
    count(distinct lower(word))::int as headwords,
    count(*) filter (where nullif(btrim(definition_pt),'') is null or nullif(btrim(part_of_speech),'') is null
      or nullif(btrim(example),'') is null or metadata->'curation'->>'editorialStatus' is distinct from 'approved')::int as incomplete,
    count(*) filter (where metadata->'curation'->'classification'->>'estimated'='true')::int as estimated
    from words`;
  expect(catalog).toMatchObject({ ids: 1000, keys: 1000, headwords: 1000, incomplete: 0, estimated: 167 });
  const email = `guessword-catalog-session-${randomUUID()}@example.com`;
  const [ipA, ipB] = randomBytes(2);
  const ip = `198.19.${ipA}.${ipB}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  try {
    const signup = await page.request.post("/api/auth/sign-up/email", {
      headers: { Origin: new URL(baseURL!).origin, "x-forwarded-for": ip },
      data: { email, password: randomUUID(), name: "Sessão real de teste" },
    });
    expect(signup.ok()).toBe(true);
    const { user } = await signup.json();
    await page.goto("/aprender");
    let completed = 0;
    for (const size of [5, 10, 20, 30, 50]) {
      const withHints = size === 5;
      await page.setViewportSize({ width: withHints ? 390 : 1440, height: 900 });
      await page.getByLabel("Palavras por sessão").selectOption(String(size));
      const created = page.waitForResponse(response =>
        response.url().endsWith("/api/study/challenges") && response.request().method() === "POST");
      await page.getByRole("button", { name: withHints ? "Digitação com dicas" : "Digitação sem dicas" }).click();
      const first = await (await created).json();
      if (withHints) {
        expect(first.prompt.revealedLetters).toHaveLength(1);
        expect(first.prompt).toHaveProperty("definitionPt");
      } else {
        expect(Object.keys(first).sort()).toEqual([
          "batch", "challengeId", "expiresAt", "level", "mode", "queue", "startedAt", "timerSeconds",
        ]);
        expect(first.batch).toEqual({ size, position: 1, source: "current_level" });
      }
      for (let number = 1; number <= size; number++) {
        await expect(page.locator(".gw-session-progress strong")).toHaveText(`${number} / ${size}`, { timeout: 12_000 });
        if (!withHints && number === 1) {
          const [answer] = await sql`select w.word from words w join study_sessions s on s.word_id=w.id
            where s.id=${first.challengeId} and s.user_id=${user.id}`;
          await page.getByLabel("Sua resposta").fill(answer.word);
          await page.getByRole("button", { name: "Enviar resposta" }).click();
          await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
        } else {
          await page.getByRole("button", { name: "Não sei", exact: true }).click();
          await expect(page.getByText("Você escolheu “Não sei”.", { exact: false })).toBeVisible();
          await page.getByRole("button", { name: /^(Próxima palavra|Ver resumo)$/ }).click();
        }
      }
      await expect(page.getByRole("heading", { name: "Sessão concluída" })).toBeVisible();
      completed += size;
      const [actual] = await sql`select count(*)::int as attempts from study_attempts where user_id=${user.id}`;
      expect(actual.attempts).toBe(completed);
      await page.getByRole("button", { name: "Nova sessão" }).click();
    }
  } finally {
    await sql.query("delete from users where email=$1", [email]);
    await sql.query("delete from rate_limits where split_part(key,'|',1)=$1", [ip]);
  }
});

test("inline slots and automatic progression for all five session sizes", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).hostname.endsWith(".neon.tech")) throw Error("Expected Neon development URL");
  const sql = neon(url);
  const [target] = await sql`select current_database()='neondb' and current_setting('neon.branch_id',true)='br-holy-shape-b6jokil2' as ok`;
  expect(target.ok).toBe(true);
  const email = `guessword-session-${randomUUID()}@example.com`;
  const [ipA, ipB] = randomBytes(2);
  const ip = `198.19.${ipA}.${ipB}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  try {
    const signup = await page.request.post("/api/auth/sign-up/email", {
      headers: { Origin: new URL(baseURL!).origin, "x-forwarded-for": ip },
      data: { email, password: randomUUID(), name: "Sessão de teste" },
    });
    expect(signup.status()).toBe(200);
    await page.goto("/aprender");
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 10_000));
    let issued = 0;
    let expiresAt = 0;
    let answers: string[] = [];
    let hintRequests: string[] = [];
    await page.route("**/api/study/challenges**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/hint")) {
        hintRequests.push(path);
        await route.fulfill({ json: { hint: { position: 1, letter: "a" } } });
      } else if (path.endsWith("/submit")) {
        const { answer } = route.request().postDataJSON() as { answer: string };
        answers.push(answer);
        const timedOut = await page.evaluate(() => Date.now()) >= expiresAt;
        await route.fulfill({ json: {
          answer, correct: !timedOut && (answer === "rain" || answer === "ráin"), timedOut,
          word: { word: "rain", definition: "Water falling from clouds", definitionPt: "Chuva", example: "It might rain." },
          progress: { consecutiveCorrect: 0, nextReviewAt: null },
        } });
      } else {
        const { mode } = route.request().postDataJSON() as { mode: string };
        expiresAt = await page.evaluate(() => Date.now()) + 20_000;
        await route.fulfill({ json: {
          challengeId: String(++issued), mode, level: "A1", expiresAt: new Date(expiresAt).toISOString(), timerSeconds: 20,
          ...(mode === "typed_with_hints" ? { prompt: { wordLength: 4, definitionPt: "Chuva", revealedLetters: [{ position: 0, letter: "r" }] } } : {}),
        } });
      }
    });
    const sizeSelector = page.getByLabel("Palavras por sessão");
    await expect(sizeSelector.locator("option")).toHaveText([5, 10, 20, 30, 50].map(size => `${size} palavras`));
    const entry = page.getByLabel("Sua resposta");
    const slots = page.locator(".gw-letter-slot");
    const submit = page.getByRole("button", { name: "Enviar resposta" });
    for (const size of [5, 10, 20, 30, 50]) {
      const withHints = size === 5;
      issued = 0;
      answers = [];
      hintRequests = [];
      await page.setViewportSize({ width: withHints || size === 20 ? 360 : 1440, height: 900 });
      await sizeSelector.selectOption(String(size));
      await page.getByRole("button", { name: withHints ? "Digitação com dicas" : "Digitação sem dicas" }).click();
      for (let word = 1; word <= size; word++) {
        await expect(page.locator(".gw-session-progress strong")).toHaveText(`${word} / ${size}`);
        await expect(entry).toBeFocused();
        await expect(entry).toHaveValue("");
        if (word === 1) {
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          if (withHints) {
            await expect(slots).toHaveText(["r", "_", "_", "_"]);
            await page.clock.runFor(9_500);
            expect(hintRequests).toEqual([]);
            await expect(slots).toHaveText(["r", "_", "_", "_"]);
            await submit.click();
            await expect(page.getByText("Digite sua resposta ou escolha “Não sei”.")).toBeVisible();
            expect(answers).toHaveLength(0);
            await entry.pressSequentially("áin");
            await expect(slots).toHaveText(["r", "á", "i", "n"]);
            await expect(slots.first()).toHaveAttribute("data-state", "revealed");
            await expect(slots.nth(1)).toHaveAttribute("data-state", "typed");
            await entry.press("Backspace");
            await expect(slots).toHaveText(["r", "á", "i", "_"]);
            await entry.pressSequentially("n");
            await submit.click();
          } else {
            await expect(slots).toHaveText(["_"]);
            if (size === 10) {
              await page.clock.runFor(12_000);
              await expect(page.locator('.gw-letter-slot[data-state="revealed"]')).toHaveCount(0);
            }
            await entry.fill("rain");
            await expect(slots).toHaveText(["r", "a", "i", "n", "_"]);
            await entry.press("Enter");
          }
          await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
        } else if (word === 2 && withHints) {
          await page.clock.runFor(1_000);
          expect(hintRequests).toEqual([]);
          await expect(slots).toHaveText(["r", "_", "_", "_"]);
          await entry.fill("xin");
          // The page sends the request after the clock moves, so wait for its answer before checking it.
          await Promise.all([
            page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/hint"), { timeout: 5_000 }),
            page.clock.runFor(9_500),
          ]);
          expect(hintRequests).toEqual(["/api/study/challenges/2/hint"]);
          await expect(slots).toHaveText(["r", "a", "i", "n"]);
          await expect(slots.nth(1)).toHaveAttribute("data-state", "revealed");
          await submit.click();
          await expect(page.getByText("Resposta correta.", { exact: true })).toBeVisible();
        } else if (withHints && word === 3) {
          await page.getByRole("button", { name: "Não sei", exact: true }).click();
          await expect(page.getByText("Você escolheu “Não sei”.", { exact: false })).toBeVisible();
          expect(answers.at(-1)).toBe("");
        } else if (withHints && word === 4) {
          await page.clock.runFor(20_500);
          await expect(entry).toHaveAttribute("readonly", "");
          expect(answers).toHaveLength(word - 1);
          await page.getByRole("button", { name: "Ver resultado" }).click();
          await expect(page.getByText("Tempo esgotado.", { exact: true })).toBeVisible();
          expect(answers.at(-1)).toBe("");
        } else {
          await entry.fill("x");
          await submit.click();
          await expect(page.getByText("Resposta incorreta.", { exact: true })).toBeVisible();
        }
        expect(issued).toBe(word);
        expect(answers).toHaveLength(word);
        const delay = word === 1 || (word === 2 && withHints) ? 1_000 : 5_000;
        await page.clock.runFor(delay - 1);
        expect(issued).toBe(word);
        await expect(page.locator(".gw-session-progress strong")).toHaveText(`${word} / ${size}`);
        await page.clock.runFor(1);
      }
      await expect(page.getByRole("heading", { name: "Sessão concluída" })).toBeVisible();
      await expect(page.locator("dl.gw-feedback")).toContainText(`${size} / ${size}`);
      await expect(page.locator("dl.gw-feedback > div").filter({ hasText: "Acertos" }).locator("dd")).toHaveText(withHints ? "2" : "1");
      await expect(page.locator("dl.gw-feedback > div").filter({ hasText: "Erros" }).locator("dd")).toHaveText(String(size - (withHints ? 2 : 1)));
      await expect(page.locator("dl.gw-feedback > div").filter({ hasText: "Tempo esgotado" }).locator("dd")).toHaveText(withHints ? "1" : "0");
      expect(issued).toBe(size);
      // Checked at the end of the session, when a late request would already have arrived.
      if (!withHints) expect(hintRequests).toEqual([]);
      await page.getByRole("button", { name: "Nova sessão" }).click();
    }
  } finally {
    await sql.query("delete from users where email=$1", [email]);
    await sql.query("delete from rate_limits where split_part(key,'|',1)=$1", [ip]);
  }
});
