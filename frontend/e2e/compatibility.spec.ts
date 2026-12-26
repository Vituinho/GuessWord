import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1" || !process.env.GW_COMPAT, "Opt-in local compatibility suite");

test("account, libraries, keyboard, exercise and progress", async ({ page, browserName, baseURL, browser }) => {
  test.setTimeout(300000);
  if (baseURL !== "http://127.0.0.1:3100") throw Error("Expected local build");
  const sql = neon(process.env.DATABASE_URL!);
  const [branch] = await sql`select current_database()='neondb' and current_setting('neon.branch_id',true)='br-holy-shape-b6jokil2' as ok`;
  expect(branch.ok).toBe(true);
  const email = "gw-compat-" + randomUUID() + "@example.com";
  const password = randomUUID();
  const alternate = randomUUID();
  const token = randomUUID();
  const expiry = randomUUID();
  const headers = { origin: baseURL };
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  page.setDefaultTimeout(25000);
  try {
    await page.goto("/login");
    await page.getByText("Esqueci minha senha").click();
    await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
    await expect(page.getByLabel("Código de recuperação")).toBeVisible();
    if (!process.env.RESEND_API_KEY && !process.env.GW_MAIL_OUTBOX) await expect(page.getByRole("button", { name: "Solicitar link" })).toHaveCount(0);
    await page.goto("/cadastro");
    await page.getByLabel("Nome", { exact: true }).fill("Teste");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByLabel("Confirme a senha").fill(password);
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Teste.", exact: true })).toBeVisible({ timeout: 45000 });
    await fits();
    const [user] = await sql`select id from users where email=${email}`;
    await page.goto("/configuracoes");
    await page.getByLabel("Exercícios por dia").selectOption("10");
    // Saving and refreshing crosses the network to the database several times.
    await expect(page.getByText("Meta salva na sua conta.")).toBeVisible({ timeout: 20_000 });
    const second = await browser.newContext({ baseURL });
    try {
      expect((await second.request.post("/api/auth/sign-in/email", { headers, data: { email, password } })).ok()).toBe(true);
      const session = await (await second.request.get("/api/auth/get-session")).json();
      expect(session.user.dailyGoal).toBe(10);
      expect((await second.request.post("/api/auth/update-user", { headers, data: { dailyGoal: 12 } })).ok()).toBe(false);
      const changes = await Promise.all([second.request, page.request].map((client, i) =>
        client.post("/api/auth/update-user", { headers, data: { dailyGoal: i ? 20 : 15 } })));
      expect(changes.every(response => response.ok())).toBe(true);
      const [row] = await sql`select daily_goal from users where id=${user.id}`;
      expect([15, 20]).toContain(row.daily_goal);
    } finally { await second.close(); }
    await page.setViewportSize({ width: 360, height: 800 });
    const menu = page.getByLabel("Abrir navegação");
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await menu.click();
    await page.getByRole("navigation", { name: "Navegação móvel" }).getByText("Vocabulário").click();
    await page.getByRole("table").getByRole("link").first().click();
    await page.getByRole("button", { name: "Ouvir voz sintetizada" }).click();
    console.log(browserName, "speech API", await page.evaluate(() => "speechSynthesis" in window));
    await page.getByRole("button", { name: "Criar lista" }).click();
    await page.getByLabel("Nome da lista").fill("Viagens");
    await page.getByRole("button", { name: "Salvar lista" }).click();
    await page.getByRole("button", { name: "Remover palavra" }).click();
    await expect(page.getByText("Palavra removida.")).toBeVisible();
    await page.getByRole("button", { name: "Adicionar palavra" }).click();
    await expect(page.getByText("Palavra adicionada.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Remover palavra" })).toBeVisible();
    await fits();
    await page.goto("/aprender");
    await page.getByRole("button", { name: "Digitação sem dicas" }).click();
    await expect(page.locator('.gw-letter-slot[data-state="revealed"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Não sei", exact: true }).click();
    await expect(page.locator(".gw-feedback time")).toBeVisible();
    await fits();
    const target = await page.locator(".gw-study h2").innerText();
    await page.getByText("Ocultar e praticar de memória").click();
    await page.getByLabel("Palavra em inglês").fill(target);
    await page.getByRole("button", { name: "Conferir" }).click();
    await expect(page.getByText("Você lembrou!")).toBeVisible();
    const [count] = await sql`select count(*)::int as n from study_attempts where user_id=${user.id}`;
    expect(count.n).toBe(1);
    await page.goto("/progresso?period=7");
    await expect(page.locator(".gw-chart").first()).toBeVisible();
    await fits();
    await page.setViewportSize({ width: 1440, height: 960 });
    await fits();
    if (browserName === "chromium") {
      // Test isolated token consumption independently from the external mail transport.
      const { createEmailVerificationToken } = await import("better-auth/api");
      const signed = await createEmailVerificationToken(process.env.BETTER_AUTH_SECRET!, email, undefined, 600, { userId: user.id });
      await page.goto("/confirmar-email#" + signed);
      await page.getByRole("button", { name: "Confirmar e-mail" }).click();
      await expect(page.getByText("E-mail confirmado.")).toBeVisible();
      await sql`insert into verifications (id,identifier,value,expires_at) values
        (${randomUUID()},${"reset-password:" + token},${user.id},now()+interval '30 minutes'),
        (${randomUUID()},${"reset-password:" + expiry},${user.id},now()-interval '1 minute')`;
      const reset = (key: string) => page.request.post("/api/auth/reset-password", { headers, data: { token: key, newPassword: alternate } });
      expect((await reset(expiry)).ok()).toBe(false);
      await page.goto("/redefinir#" + token);
      await page.getByLabel("Nova senha (8").fill(alternate);
      await page.getByLabel("Confirme a nova senha").fill(alternate);
      await page.getByRole("button", { name: "Salvar nova senha" }).click();
      await expect(page.getByText("Senha alterada. Entre novamente.")).toBeVisible();
      expect((await reset(token)).ok()).toBe(false);
      expect((await page.request.get("/api/vocabulary/progress")).status()).toBe(401);
      expect((await page.request.post("/api/auth/sign-in/email", { headers, data: { email, password: alternate } })).ok()).toBe(true);
    }
  } finally {
    await sql`delete from verifications where identifier in (${"reset-password:" + token},${"reset-password:" + expiry})`;
    await sql`delete from users where email=${email}`;
  }
});
