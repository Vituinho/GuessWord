import { randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the verified Neon development branch");

test("real registration, login and OpenUI dashboard on desktop and mobile", async ({ page }) => {
  test.setTimeout(180_000);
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
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Vocabulário" }).click();
    await expect(page.getByRole("heading", { name: "Vocabulário" })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByLabel("Abrir navegação").click();
    await page.getByRole("navigation", { name: "Navegação móvel" }).getByRole("link", { name: "Configurações" }).click();
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Confira seu e-mail e senha.");
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Olá, Marina." })).toBeVisible();
  } finally {
    try { if (confirmed) await pool.query("delete from users where email=$1", [email]); }
    finally { await pool.end(); }
  }
});
