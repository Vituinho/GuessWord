import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { cleanUp, developmentDatabase, device, password, register, signIn } from "./support/account";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the development branch");

const fits = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("a person creates codes, forgets the password and gets back in with one of them", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const db = await developmentDatabase();
  const owner = await register(browser, baseURL!);
  const contexts = [owner.context];
  const stored = async () => (await db.query("select code_hash from recovery_codes where user_id=$1", [owner.id])).rows.map(row => row.code_hash as string);
  try {
    const page = await owner.context.newPage();
    await page.goto("/");
    await page.getByRole("link", { name: "Gerar códigos" }).click();
    await expect(page.getByText("Você ainda não tem códigos disponíveis.")).toBeVisible();
    const section = page.locator("#codigos");
    await section.getByLabel("Confirme sua senha").fill("errada-123");
    await section.getByRole("button", { name: "Gerar códigos" }).click();
    await expect(section.getByRole("alert")).toHaveText("Senha atual incorreta.");
    expect(await stored()).toEqual([]);
    await section.getByLabel("Confirme sua senha").fill(owner.password);
    await section.getByRole("button", { name: "Gerar códigos" }).click();
    const list = section.getByRole("list", { name: "Códigos de recuperação" });
    await expect(list.getByRole("listitem")).toHaveCount(10);
    expect(await fits(page)).toBe(true);
    const codes = await list.getByRole("listitem").allInnerTexts();
    const [file] = await Promise.all([page.waitForEvent("download"), section.getByRole("button", { name: "Baixar códigos" }).click()]);
    const text = readFileSync((await file.path())!, "utf8");
    for (const code of codes) expect(text).toContain(code);
    const hashes = await stored();
    expect(hashes).toHaveLength(10);
    for (const code of codes) expect(hashes.join()).not.toContain(code.replaceAll("-", "").toLowerCase());
    const exported = await (await owner.context.request.get("/api/account/export")).text();
    for (const hash of hashes) expect(exported).not.toContain(hash);

    // Once dismissed, or reloaded, they never come back.
    await section.getByRole("button", { name: "Já guardei" }).click();
    await expect(section.getByText("10 de 10 códigos disponíveis")).toBeVisible();
    await page.reload();
    await expect(section.getByText("10 de 10 códigos disponíveis")).toBeVisible();
    expect(await page.content()).not.toContain(codes[0]);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Gerar códigos" })).toHaveCount(0);

    const visitor = await device(browser, baseURL!);
    contexts.push(visitor.context);
    const outside = await visitor.context.newPage();
    await outside.goto("/login");
    await outside.getByRole("link", { name: "Esqueci minha senha" }).click();
    const next = password();
    const fill = async (email: string, code: string) => {
      await outside.getByLabel("E-mail da conta").fill(email);
      await outside.getByLabel("Código de recuperação").fill(code);
      await outside.getByLabel("Nova senha", { exact: true }).fill(next);
      await outside.getByLabel("Confirme a senha").fill(next);
      await outside.getByRole("button", { name: "Alterar senha" }).click();
    };
    expect(await fits(outside)).toBe(true);
    const refusal = "E-mail ou código inválido. Confira os dois ou use outro código.";
    await fill("ninguem-" + owner.email, codes[0]);
    await expect(outside.locator("form").getByRole("alert")).toHaveText(refusal);
    await fill(owner.email, "0000-0000-0000-0000");
    await expect(outside.locator("form").getByRole("alert")).toHaveText(refusal);
    await fill(owner.email, codes[0].toLowerCase().replaceAll("-", " "));
    await expect(outside.getByText("Senha alterada e todos os dispositivos desconectados.")).toBeVisible();

    expect(await owner.session()).toBeNull();
    await page.goto("/configuracoes");
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("E-mail").fill(owner.email);
    await page.getByLabel("Senha", { exact: true }).fill(next);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible({ timeout: 20_000 });
    expect(await stored()).toHaveLength(9);
    const old = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(old.context);
    expect(old.status).toBe(401);
  } finally { await cleanUp(db, [owner], contexts); }
});

test("simultaneous requests leave one set of codes and spend a code once", async ({ browser, baseURL }) => {
  const db = await developmentDatabase();
  const owner = await register(browser, baseURL!);
  const other = await register(browser, baseURL!);
  const visitors = await Promise.all([1, 2, 3, 4].map(() => device(browser, baseURL!)));
  try {
    const sets = await Promise.all([1, 2, 3].map(async () => (await owner.post("/api/auth/recovery-codes/generate", { password: owner.password })).json()));
    const total = async (id: string) => (await db.query("select count(*)::int as n from recovery_codes where user_id=$1", [id])).rows[0].n;
    expect(await total(owner.id)).toBe(10);
    const theirs = (await (await other.post("/api/auth/recovery-codes/generate", { password: other.password })).json()).codes;

    // Only the set that was stored last works, and each of its codes works once.
    const recover = async (code: string, client: (typeof visitors)[number], newPassword = password()) =>
      (await client.post("/api/auth/recovery-codes/recover", { email: owner.email, code, newPassword })).status();
    const first = [];
    for (const [index, { codes }] of sets.entries()) first.push(await recover(codes[0], visitors[index]));
    expect(first.sort()).toEqual([200, 400, 400]);
    const fresh = await signInAgain();
    const { codes } = await (await fresh.client.post("/api/auth/recovery-codes/generate", { password: fresh.secret })).json();
    const race = await Promise.all(visitors.map(client => recover(codes[0], client)));
    expect(race.sort()).toEqual([200, 400, 400, 400]);
    expect(await total(owner.id)).toBe(9);
    expect((await db.query("select 1 from sessions where user_id=$1", [owner.id])).rowCount).toBe(0);
    expect(await recover(theirs[0], visitors[0])).toBe(400);
    expect(await total(other.id)).toBe(10);
    expect((await other.session()).user.id).toBe(other.id);
    await fresh.client.context.close();

    async function signInAgain() {
      const secret = password();
      const { rows: [{ stored }] } = await db.query("select password as stored from accounts where user_id=$1", [other.id]);
      // The winning request chose a random password, so give the account a known one.
      await db.query("update accounts set password=$2 where user_id=$1", [owner.id, stored]);
      const client = await signIn(browser, baseURL!, owner.email, other.password);
      expect(client.status).toBe(200);
      const changed = await client.post("/api/auth/change-password", { currentPassword: other.password, newPassword: secret });
      expect(changed.status()).toBe(200);
      return { client, secret };
    }
  } finally { await cleanUp(db, [owner, other], [owner.context, other.context, ...visitors.map(({ context }) => context)]); }
});

test("guessing codes is throttled", async ({ browser, baseURL }) => {
  test.skip(process.env.GUESSWORD_E2E_USE_BUILD !== "1", "Rate limits are only active in a production build");
  const visitor = await device(browser, baseURL!);
  const attempts = [];
  for (let i = 0; i < 6; i++) {
    attempts.push((await visitor.post("/api/auth/recovery-codes/recover", { email: "ninguem@example.com", code: "0", newPassword: password() })).status());
  }
  expect(attempts).toEqual([400, 400, 400, 400, 400, 429]);
  await visitor.context.close();
});
