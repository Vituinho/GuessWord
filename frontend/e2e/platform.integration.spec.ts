import { randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the verified Neon development branch");
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.18.0.8" } });

test("real registration, login and OpenUI dashboard on desktop and mobile", async ({ page }) => {
  test.setTimeout(240_000);
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).hostname.endsWith(".neon.tech")) throw new Error("Expected Neon development URL");
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 10000 });
  const email = `guessword-test-${randomUUID()}@example.com`;
  const password = randomUUID();
  let confirmed = false;
  try {
    const { rows: [target] } = await pool.query("select current_database()='neondb' and current_setting('neon.branch_id',true)=$1 as expected", ["br-holy-shape-b6jokil2"]);
    expect(target.expected).toBe(true);
    confirmed = true;
    await page.goto("/cadastro");
    await page.getByLabel("Nome", { exact: true }).fill("Marina Teste");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByLabel("Confirme a senha").fill(password);
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Marina." })).toBeVisible({ timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Beginner" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Palavras conhecidas no nível" })).toHaveJSProperty("value", 0);
    const { rows: [catalog] } = await pool.query("select count(*)::int as total from words where level='A1'");
    await expect(page.getByText(`0 de ${catalog.total} palavras conhecidas`, { exact: false })).toBeVisible();
    await expect(page.getByText("Seu histórico começa aqui")).toBeVisible();
    const certificate = page.getByRole("region", { name: "Certifique sua proficiência em inglês" });
    await expect(certificate.getByRole("link", { name: "Conhecer o teste de 50 minutos" })).toHaveAttribute("href", "https://www.efset.org/pt/ef-set-50/");
    await expect(certificate.getByRole("link", { name: "Conhecer o teste de 90 minutos" })).toHaveAttribute("href", "https://www.efset.org/pt/4-skill/");
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const menu = page.getByLabel("Abrir navegação");
    await menu.click();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await menu.click();
    await page.getByRole("main").click({ position: { x: 305, y: 25 } });
    await expect(page.getByRole("navigation", { name: "Navegação móvel" })).toBeHidden();
    await page.setViewportSize({ width: 1260, height: 840 });
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Vocabulário" }).click();
    await expect(page.getByRole("heading", { name: "Vocabulário" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("table")).toBeVisible();
    await page.getByLabel("Nível CEFR").selectOption("C2");
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    await expect(page.getByRole("table").getByRole("cell", { name: "C2", exact: true })).toHaveCount(20);
    await page.getByLabel("Nível CEFR").selectOption("");
    await page.getByLabel("Buscar palavra ou significado").fill("bread");
    await page.getByLabel("Classe gramatical").fill("noun");
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    const bread = page.getByRole("row").filter({ has: page.getByRole("link", { name: "bread", exact: true }) });
    await expect(bread.getByRole("cell", { name: "A1", exact: true })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    const star = page.getByRole("button", { name: "Favorito de bread", exact: true });
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "false");
    expect(await page.locator(".gw-library .gw-table-scroll").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.setViewportSize({ width: 1260, height: 840 });
    await page.getByLabel("Buscar palavra ou significado").fill("pão");
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    await expect(bread).toBeVisible();
    await page.getByLabel("Buscar palavra ou significado").fill("amiga");
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    await expect(page.getByRole("link", { name: "friend", exact: true })).toBeVisible();
    await page.getByLabel("Classe gramatical").fill("verb");
    await page.getByRole("button", { name: "Filtrar", exact: true }).click();
    await expect(page.getByText("Nenhuma palavra encontrada")).toBeVisible();
    await page.getByRole("link", { name: "Limpar filtros" }).click();
    await expect(page.getByLabel("Buscar palavra ou significado")).toHaveValue("");
    await expect(page.getByLabel("Classe gramatical")).toHaveValue("");
    await expect(page.getByRole("table")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByLabel("Classe gramatical")).toBeHidden();
    await expect(page.getByRole("table").getByRole("link").first()).toBeInViewport();
    await page.getByRole("button", { name: "Mais filtros" }).click();
    await expect(page.getByLabel("Classe gramatical")).toBeVisible();
    await page.setViewportSize({ width: 1260, height: 840 });
    await page.goto("/vocabulario?palavra=0");
    await expect(page.getByText("Palavra indisponível")).toBeVisible();
    const { rows: [apple] } = await pool.query("select id,example_translation from words where word_key='apple'");
    expect(apple.example_translation).toBe("Ela levou uma maçã para o almoço.");
    await page.goto(`/vocabulario?palavra=${apple.id}`);
    await expect(page.getByRole("heading", { name: "apple", exact: true })).toBeVisible();
    await expect(page.getByText(apple.example_translation, { exact: true })).toBeVisible();
    await expect(page.getByText("Inglês americano", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Combinações comuns" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Antônimos no contexto" })).toHaveCount(0);
    await page.evaluate(() => {
      window.speechSynthesis.speak = utterance => { document.body.dataset.spoken = utterance.text; };
    });
    await page.getByRole("button", { name: "Ouvir voz sintetizada" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-spoken", "apple");
    await page.setViewportSize({ width: 390, height: 844 });
    const { rows: [family] } = await pool.query("select id from words where word_key='family'");
    await page.goto(`/vocabulario?palavra=${family.id}`);
    await expect(page.getByRole("heading", { name: "family", exact: true })).toBeVisible();
    await expect(page.getByText("Inglês americano", { exact: false })).toContainText("/ˈfæməɫi/ · /ˈfæmɫi/");
    await expect(page.getByText("Inglês britânico", { exact: false })).toContainText("/fˈæmli/ · /fˈæməli/");
    await expect(page.getByText("family reunion", { exact: true })).toBeVisible();
    const { rows: [kind] } = await pool.query("select id from words where word_key='kind'");
    await page.goto(`/vocabulario?palavra=${kind.id}`);
    await expect(page.getByText("considerate", { exact: true })).toBeVisible();
    await expect(page.getByText("unkind", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByLabel("Abrir navegação").click();
    await page.getByRole("navigation", { name: "Navegação móvel" }).getByRole("link", { name: "Configurações" }).click();
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    await page.getByLabel("Nome de exibição").fill("Marina Costa");
    await page.getByRole("button", { name: "Salvar nome" }).click();
    await expect(page.getByText("Nome atualizado.")).toBeVisible();
    await page.getByLabel("Exercícios por dia").selectOption("5");
    await expect(page.getByText("Meta salva na sua conta.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Nome de exibição")).toHaveValue("Marina Costa");
    await expect(page.getByLabel("Exercícios por dia")).toHaveValue("5");
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Confira seu e-mail e senha.");
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Olá, Marina." })).toBeVisible();
    await page.setViewportSize({ width: 1260, height: 840 });
    const nav = page.getByRole("navigation", { name: "Navegação principal" });
    await nav.getByRole("link", { name: "Vocabulário" }).click();
    const first = page.getByRole("table").getByRole("link").first();
    const word = (await first.innerText()).trim();
    await first.click();
    await expect(page.getByRole("heading", { name: word, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Definição em inglês" })).toBeVisible();
    const { rows: [fixture] } = await pool.query("select id from users where email=$1", [email]);
    const { rows: [attempts] } = await pool.query("select count(*)::int as total from study_attempts where user_id=$1", [fixture.id]);
    expect(attempts.total).toBe(0);
    const favorite = page.getByRole("button", { name: "Favoritar", exact: true });
    const requestGate = Promise.withResolvers<void>();
    await page.route("**/api/vocabulary/favorites/*", async route => {
      await requestGate.promise;
      await route.continue();
    }, { times: 1 });
    try {
      await favorite.click();
      await expect(favorite).toBeDisabled();
    } finally {
      requestGate.resolve();
    }
    await expect(page.getByRole("button", { name: "Remover dos favoritos" })).toBeVisible();
    await page.getByRole("link", { name: "Voltar ao vocabulário" }).click();
    await page.getByRole("link", { name: "Favoritas", exact: true }).click();
    await page.getByRole("table").getByRole("link", { name: word, exact: true }).click();
    await page.getByRole("button", { name: "Remover dos favoritos" }).click();
    await expect(page.getByRole("button", { name: "Favoritar", exact: true })).toBeVisible();

    await nav.getByRole("link", { name: "Listas", exact: true }).click();
    await page.getByRole("button", { name: "Criar lista" }).click();
    await page.getByLabel("Nome da lista").fill("Coleção de teste");
    await page.getByRole("button", { name: "Salvar lista" }).click();
    await page.getByRole("link", { name: "Coleção de teste" }).click();
    await page.getByRole("button", { name: "Editar lista" }).click();
    await page.getByLabel("Nome da lista").fill("Coleção editada");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("heading", { name: "Coleção editada" })).toBeVisible();
    await page.getByLabel("Buscar no vocabulário").fill(word);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.getByRole("listitem").filter({ has: page.getByText(word, { exact: true }) }).getByRole("button", { name: "Adicionar palavra" }).click();
    await expect(page.getByText("Palavras na lista: 1 · 0 estudadas · 0 conhecidas")).toBeVisible();
    await page.getByRole("button", { name: "Remover palavra" }).click();
    await expect(page.getByText("Lista vazia")).toBeVisible();
    await page.getByRole("button", { name: "Excluir lista" }).click();
    await page.getByRole("button", { name: "Confirmar exclusão" }).click();
    await expect(page.getByText("Nenhuma lista criada")).toBeVisible();

    await nav.getByRole("link", { name: "Aprender", exact: true }).click();
    await page.getByRole("button", { name: "Digitação sem dicas" }).click();
    await expect(page.getByRole("heading", { name: "Digite a palavra" })).toBeVisible();
    const { rows: [challenge] } = await pool.query(
      "select w.id, w.word, w.definition, w.definition_pt, w.example, w.example_translation from study_sessions s join words w on w.id=s.word_id where s.user_id=$1 order by s.created_at desc limit 1",
      [fixture.id],
    );
    const study = page.getByRole("main");
    for (const value of [challenge.word, challenge.definition, challenge.definition_pt, challenge.example, challenge.example_translation]) {
      if (value) await expect(study.getByText(value, { exact: true })).toHaveCount(0);
    }
    await expect(study.getByRole("button", { name: "Ouvir voz sintetizada" })).toHaveCount(0);
    await expect(page.getByLabel("Sua resposta")).toBeFocused();
    await study.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(study.getByRole("alert")).toContainText("Digite sua resposta");
    await page.getByLabel("Sua resposta").fill(challenge.word);
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(study.getByRole("heading", { name: challenge.word, exact: true })).toBeVisible();
    await expect(study.getByText(challenge.example, { exact: true })).toBeVisible();
    if (challenge.example_translation) {
      await expect(study.getByText(challenge.example_translation, { exact: true })).toBeVisible();
    }
    await expect(study.getByRole("button", { name: "Ouvir voz sintetizada" })).toBeVisible();
    await expect(study.getByText("Acertos consecutivos", { exact: false })).toContainText("1");
    await expect(study.locator("time")).toContainText("Brasília");
    await expect(study.getByText("2 / 10", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Sua resposta")).toBeFocused();
    await expect(study.locator('.gw-letter-slot[data-state="revealed"]')).toHaveCount(0);
    await expect(study.getByText(challenge.example, { exact: true })).toHaveCount(0);
    await pool.query("update user_word_progress set next_review_at=now()-interval '1 minute' where user_id=$1 and word_id=$2", [fixture.id, challenge.id]);
    await nav.getByRole("link", { name: "Revisões", exact: true }).click();
    await expect(page.getByText("Vencida em", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Iniciar revisão" }).click();
    await page.getByRole("button", { name: "Digitação com dicas" }).click();
    await expect(page.getByRole("heading", { name: "Digite a palavra" })).toBeVisible();
    const letters = Array.from(challenge.word as string);
    const revealed = study.locator('.gw-letter-slot[data-state="revealed"]');
    if (letters.length > 2) {
      await expect(revealed).toHaveText(letters.slice(0, 1));
      await expect(revealed).toHaveText(letters.slice(0, 2), { timeout: 16000 });
    }
    await page.getByLabel("Sua resposta").fill(letters.slice(await revealed.count()).join(""));
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(study.getByRole("heading", { name: challenge.word, exact: true })).toBeVisible();
    await expect(study.getByText("Conhecida", { exact: true })).toBeVisible();
    await expect(study.getByRole("heading", { name: "Sessão concluída" })).toBeVisible({ timeout: 15000 });
    await expect(study.getByText("Você concluiu as revisões disponíveis ao iniciar a sessão.")).toBeVisible();
    await expect(study.getByRole("link", { name: "Ver meu progresso" })).toHaveAttribute("href", "/progresso");
    await nav.getByRole("link", { name: "Configurações" }).click();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const progress = page.getByRole("region", { name: "Progresso geral" });
    const completed = progress.getByText("Exercícios concluídos").locator("..");
    await expect(completed.getByText("2", { exact: true })).toBeVisible({ timeout: 30_000 });
    const week = page.getByRole("region", { name: "Prática de hoje" });
    await expect(week.getByRole("listitem")).toHaveCount(7);
    await expect(week.getByRole("progressbar")).toHaveJSProperty("value", 40);
    await page.reload();
    await expect(completed.getByText("2", { exact: true })).toBeVisible();
  } finally {
    try { if (confirmed) await pool.query("delete from users where email=$1", [email]); }
    finally { await pool.end(); }
  }
});
