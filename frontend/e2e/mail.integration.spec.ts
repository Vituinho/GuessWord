import { randomInt, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "@neondatabase/serverless";
import { expect, test, type Browser } from "@playwright/test";

// The rules of both flows are covered without a database in src/server/auth/mail-flows.test.ts.
// This suite proves the same journeys through the screens and the real PostgreSQL rows.
const outbox = process.env.GW_MAIL_OUTBOX;
test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1" || !outbox, "Requires the development branch and GW_MAIL_OUTBOX");

const secret = () => `Gw-secret-${randomUUID()}`;

/** Links captured for one address. Tokens stay out of assertion messages and logs. */
function linksFor(email: string) {
  return readdirSync(outbox!).filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(readFileSync(join(outbox!, name), "utf8")) as { to: string[]; link: string })
    .filter(message => message.to.includes(email)).map(message => new URL(message.link));
}

async function device(browser: Browser, baseURL: string) {
  const context = await browser.newContext({
    baseURL, viewport: { width: 375, height: 812 },
    extraHTTPHeaders: { "x-forwarded-for": `198.18.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  const post = (path: string, data: object) => context.request.post(path, { data, headers: { origin: baseURL } });
  const signedIn = async () => Boolean(await (await context.request.get("/api/auth/get-session")).json());
  return { context, post, signedIn };
}

test("recovers the password and confirms the e-mail through the captured links", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  // Before anything else, so that not even the clean-up reaches another database.
  const { rows: [target] } = await db.query(
    "select current_database()='neondb' and current_setting('neon.branch_id', true)='br-holy-shape-b6jokil2' as allowed");
  expect(target.allowed).toBe(true);
  const [email, stranger] = [0, 1].map(() => `gw-mail-${randomUUID()}@example.com`);
  const [password, next] = [secret(), secret()];
  const devices: Awaited<ReturnType<typeof device>>[] = [];
  const open = async () => { const one = await device(browser, baseURL!); devices.push(one); return one; };
  try {
    const owner = await open();
    expect((await owner.post("/api/auth/sign-up/email", { email, password, name: "Conta de teste" })).status()).toBe(200);
    const row = async () => (await db.query("select id, email_verified as verified from users where email=$1", [email])).rows[0];
    const { id, verified } = await row();
    expect(verified).toBe(false);
    expect(linksFor(email)).toHaveLength(0);

    // Confirmation, requested in the settings.
    const page = await owner.context.newPage();
    await page.goto("/configuracoes");
    await page.getByRole("button", { name: "Enviar confirmação" }).click();
    await expect(page.getByText("Enviamos um link para o seu e-mail")).toBeVisible({ timeout: 20_000 });
    const [confirmation] = linksFor(email);
    expect(confirmation.pathname).toBe("/confirmar-email");
    await page.goto("/confirmar-email#invalido");
    await page.getByRole("button", { name: "Confirmar e-mail" }).click();
    await expect(page.getByText("Link inválido ou expirado.")).toBeVisible();
    expect((await row()).verified).toBe(false);
    const visitor = await (await open()).context.newPage();
    await visitor.goto(confirmation.href);
    await visitor.getByRole("button", { name: "Confirmar e-mail" }).click();
    await expect(visitor.getByText("E-mail confirmado.")).toBeVisible();
    expect((await row()).verified).toBe(true);

    // Recovery, with the same answer for an address without an account.
    for (const address of [stranger, email]) {
      await visitor.goto("/recuperar");
      await visitor.getByLabel("E-mail", { exact: true }).fill(address);
      await visitor.getByRole("button", { name: "Solicitar link" }).click();
      await expect(visitor.getByText("Se a conta existir, você receberá um link")).toBeVisible({ timeout: 20_000 });
    }
    // Delivery happens after the answer.
    const recoveryLinks = () => linksFor(email).filter(link => link.pathname === "/redefinir");
    await expect.poll(() => recoveryLinks().length, { timeout: 20_000 }).toBe(1);
    const recovery = recoveryLinks();
    const token = decodeURIComponent(recovery[0].hash.slice(1));
    const pending = async (expired: boolean) => (await db.query(
      `update verifications set expires_at = now() ${expired ? "-" : "+"} interval '5 minutes' where identifier=$1 and value=$2`,
      [`reset-password:${token}`, id])).rowCount;
    const reset = async () => (await visitor.request.post("/api/auth/reset-password",
      { data: { token, newPassword: next }, headers: { origin: baseURL! } })).status();
    expect(await pending(true)).toBe(1);
    expect(await reset()).toBe(400);
    expect(await owner.signedIn()).toBe(true);
    // An expired attempt may already have removed the row, so ask again when it is gone.
    if (await pending(false) === 0) {
      expect((await visitor.request.post("/api/auth/request-password-reset",
        { data: { email }, headers: { origin: baseURL! } })).status()).toBe(200);
      await expect.poll(() => recoveryLinks().length, { timeout: 20_000 }).toBe(2);
    }
    await expect.poll(async () => (await db.query("select 1 from password_reset_requests where email in ($1,$2)", [email, stranger])).rowCount).toBe(0);
    expect(linksFor(stranger)).toHaveLength(0);
    const usable = recoveryLinks().find(link => link.href !== recovery[0].href) ?? recovery[0];
    await visitor.goto(usable.href);
    await visitor.getByLabel("Nova senha (8").fill(next);
    await visitor.getByLabel("Confirme a nova senha").fill(next);
    await visitor.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(visitor.getByText("Senha alterada. Entre novamente.")).toBeVisible({ timeout: 20_000 });

    expect(await owner.signedIn()).toBe(false);
    expect((await db.query("select 1 from sessions where user_id=$1", [id])).rowCount).toBe(0);
    expect(await reset()).toBe(400);
    expect((await (await open()).post("/api/auth/sign-in/email", { email, password })).status()).toBe(401);
    expect((await (await open()).post("/api/auth/sign-in/email", { email, password: next })).status()).toBe(200);
  } finally {
    await db.query("delete from verifications where value in (select id from users where email=$1)", [email]);
    await db.query("delete from password_reset_requests where email in ($1,$2)", [email, stranger]);
    await db.query("delete from users where email=$1", [email]);
    await Promise.all(devices.map(one => one.context.close()));
    await db.end();
  }
});
