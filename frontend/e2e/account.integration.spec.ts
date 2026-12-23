import { randomInt, randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";

test.skip(process.env.GUESSWORD_NEON_INTEGRATION !== "1", "Requires the development branch");

const password = () => `Gw-secret-${randomUUID()}`;

/** One device: its own cookies and its own address for the persisted rate limit. */
async function device(browser: Browser, baseURL: string) {
  const context = await browser.newContext({
    baseURL, viewport: { width: 375, height: 812 },
    extraHTTPHeaders: { "x-forwarded-for": `198.18.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  const post = (path: string, data: object, origin: string | null = baseURL) =>
    context.request.post(path, { data, headers: origin ? { origin } : {} });
  const session = async () => (await context.request.get("/api/auth/get-session")).json();
  return { context, post, session };
}

async function register(browser: Browser, baseURL: string) {
  const client = await device(browser, baseURL);
  const account = { email: `gw-account-${randomUUID()}@example.com`, password: password() };
  const response = await client.post("/api/auth/sign-up/email", { ...account, name: "Conta de teste" });
  expect(response.status()).toBe(200);
  return { ...client, ...account, id: (await response.json()).user.id as string };
}

async function signIn(browser: Browser, baseURL: string, email: string, secret: string) {
  const client = await device(browser, baseURL);
  const response = await client.post("/api/auth/sign-in/email", { email, password: secret });
  return { ...client, status: response.status() };
}

async function developmentDatabase() {
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const { rows: [target] } = await db.query(
    "select current_database()='neondb' and current_setting('neon.branch_id', true)='br-holy-shape-b6jokil2' as allowed");
  expect(target.allowed).toBe(true);
  return db;
}

async function cleanUp(db: Pool, users: { id: string; email: string }[], contexts: BrowserContext[]) {
  for (const user of users) {
    await db.query("delete from verifications where value=$1", [user.id]);
    await db.query("delete from users where id=$1 and email=$2", [user.id, user.email]);
  }
  await Promise.all(contexts.map(context => context.close()));
  await db.end();
}

/** Every row that belongs to one account. */
async function owned(db: Pool, userId: string) {
  const { rows: [counts] } = await db.query(`
    select
      (select count(*) from users where id=$1)::int as users,
      (select count(*) from sessions where user_id=$1)::int as sessions,
      (select count(*) from accounts where user_id=$1)::int as accounts,
      (select count(*) from user_word_progress where user_id=$1)::int as progress,
      (select count(*) from user_word_progress where user_id=$1 and is_favorite)::int as favorites,
      (select count(*) from user_level_progress where user_id=$1)::int as levels,
      (select count(*) from study_sessions where user_id=$1)::int as studies,
      (select count(*) from study_attempts where user_id=$1)::int as attempts,
      (select count(*) from vocabulary_lists where user_id=$1)::int as lists,
      (select count(*) from vocabulary_list_items i join vocabulary_lists l on l.id=i.list_id where l.user_id=$1)::int as items,
      (select count(*) from verifications where value=$1)::int as verifications
  `, [userId]);
  return counts as Record<string, number>;
}

/** Fills every kind of personal record through the real routes. */
async function study(client: Awaited<ReturnType<typeof register>>, db: Pool) {
  const challenge = await client.post("/api/study/challenges", { mode: "typed_without_hints" });
  expect(challenge.status()).toBe(200);
  const { challengeId } = await challenge.json();
  expect((await client.post(`/api/study/challenges/${challengeId}/submit`, { answer: "zzz" })).status()).toBe(200);
  const { rows: [{ word_id: wordId }] } = await db.query("select word_id from study_sessions where id=$1", [challengeId]);
  const headers = { origin: new URL(challenge.url()).origin };
  expect((await client.context.request.put(`/api/vocabulary/favorites/${wordId}`, { headers })).status()).toBe(200);
  const list = await client.post("/api/vocabulary/lists", { name: "Lista privada", wordId });
  expect(list.status()).toBe(201);
  expect((await client.post("/api/auth/update-user", { dailyGoal: 10 })).status()).toBe(200);
  await db.query(
    "insert into verifications(id,identifier,value,expires_at) values($1,$2,$3,now()+interval '1 hour')",
    [randomUUID(), `reset-password:${randomUUID()}`, client.id]);
  return (await list.json()).id as string;
}

test("changing the password keeps this device and ends every other one", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const db = await developmentDatabase();
  const users: { id: string; email: string }[] = [];
  const contexts: BrowserContext[] = [];
  try {
    const owner = await register(browser, baseURL!);
    const other = await register(browser, baseURL!);
    users.push(owner, other);
    const second = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(owner.context, other.context, second.context);
    expect(second.status).toBe(200);

    const anonymous = await device(browser, baseURL!);
    contexts.push(anonymous.context);
    const next = password();
    const change = { currentPassword: owner.password, newPassword: next };
    expect((await anonymous.post("/api/auth/change-password", change)).status()).toBe(401);
    expect((await owner.post("/api/auth/change-password", change, "https://example.invalid")).status()).toBe(403);
    expect((await owner.post("/api/auth/change-password", change, null)).status()).toBe(403);

    const wrong = await owner.post("/api/auth/change-password", { currentPassword: other.password, newPassword: next });
    expect(wrong.status()).toBe(400);
    expect((await wrong.json()).code).toBe("INVALID_PASSWORD");
    const weak = await owner.post("/api/auth/change-password", { currentPassword: owner.password, newPassword: "somenteletras" });
    expect(weak.status()).toBe(400);
    expect((await weak.json()).code).toBe("WEAK_PASSWORD");
    expect((await second.session())?.user.id).toBe(owner.id);

    // The other account id is ignored, and asking to keep other sessions is overridden.
    const changed = await owner.post("/api/auth/change-password", { ...change, userId: other.id, revokeOtherSessions: false });
    expect(changed.status()).toBe(200);
    expect((await owner.session())?.user.id).toBe(owner.id);
    expect(await second.session()).toBeNull();
    expect((await other.session())?.user.id).toBe(other.id);
    expect((await owned(db, owner.id)).sessions).toBe(1);

    for (const [email, secret, status] of [
      [owner.email, owner.password, 401], [owner.email, next, 200], [other.email, other.password, 200],
    ] as const) {
      const attempt = await signIn(browser, baseURL!, email, secret);
      contexts.push(attempt.context);
      expect(attempt.status).toBe(status);
    }

    // The same flow through the settings screen, on a phone-sized viewport.
    const third = await signIn(browser, baseURL!, owner.email, next);
    contexts.push(third.context);
    const page = await third.context.newPage();
    await page.goto("/configuracoes");
    const form = page.locator("#senha");
    const last = password();
    await form.getByLabel("Senha atual").fill(next);
    await form.getByLabel("Nova senha", { exact: true }).fill(last);
    await form.getByLabel("Confirme a nova senha").fill(`${last}x`);
    await form.getByRole("button", { name: "Alterar senha" }).click();
    await expect(form.getByRole("alert")).toHaveText("A confirmação não é igual à nova senha.");
    await form.getByLabel("Senha atual").fill(`${next}x`);
    await form.getByLabel("Confirme a nova senha").fill(last);
    await form.getByRole("button", { name: "Alterar senha" }).click();
    await expect(form.getByRole("alert")).toHaveText("Senha atual incorreta.");
    await form.getByLabel("Senha atual").fill(next);
    await form.getByRole("button", { name: "Alterar senha" }).click();
    await expect(form.getByRole("status")).toHaveText("Senha alterada. Os outros dispositivos foram desconectados.", { timeout: 20_000 });
    await expect(form.getByLabel("Senha atual")).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
    expect(await owner.session()).toBeNull();
  } finally {
    await cleanUp(db, users, contexts);
  }
});

test("wrong passwords are throttled", async ({ browser, baseURL }) => {
  test.skip(process.env.GUESSWORD_E2E_USE_BUILD !== "1", "Rate limits are only active in a production build");
  const db = await developmentDatabase();
  const users: { id: string; email: string }[] = [];
  const contexts: BrowserContext[] = [];
  try {
    const owner = await register(browser, baseURL!);
    users.push(owner);
    contexts.push(owner.context);
    for (const path of ["/api/auth/change-password", "/api/auth/delete-user"]) {
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 6; attempt++) {
        statuses.push((await owner.post(path, {
          currentPassword: "errada-123", newPassword: "outra-senha-1", password: "errada-123", confirmation: "EXCLUIR",
        })).status());
      }
      expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
    }
    expect((await owned(db, owner.id)).users).toBe(1);
  } finally {
    await cleanUp(db, users, contexts);
  }
});

test("deleting an account removes all of its data and nothing else", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const db = await developmentDatabase();
  const users: { id: string; email: string }[] = [];
  const contexts: BrowserContext[] = [];
  try {
    const owner = await register(browser, baseURL!);
    const other = await register(browser, baseURL!);
    users.push(owner, other);
    contexts.push(owner.context, other.context);
    const listId = await study(owner, db);
    await study(other, db);
    const second = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(second.context);
    const before = await owned(db, owner.id);
    for (const count of Object.values(before)) expect(count).toBeGreaterThan(0);
    const otherBefore = await owned(db, other.id);
    const catalog = async () => (await db.query("select count(*)::int as words from words")).rows[0].words;
    const words = await catalog();

    const request = { password: owner.password, confirmation: "EXCLUIR" };
    const anonymous = await device(browser, baseURL!);
    contexts.push(anonymous.context);
    expect((await anonymous.post("/api/auth/delete-user", request)).status()).toBe(401);
    // A fresh session alone is not enough.
    for (const incomplete of [{}, { confirmation: "EXCLUIR" }, { password: owner.password }]) {
      const refused = await owner.post("/api/auth/delete-user", incomplete);
      expect(refused.status()).toBe(400);
      expect((await refused.json()).code).toBe("CONFIRMATION_REQUIRED");
    }
    expect((await owner.post("/api/auth/delete-user", request, "https://example.invalid")).status()).toBe(403);
    expect((await owner.post("/api/auth/delete-user", request, null)).status()).toBe(403);
    expect((await second.post("/api/auth/delete-user", { ...request, password: other.password })).status()).toBe(400);
    expect(await owned(db, owner.id)).toEqual(before);

    // Failure halfway: hold a row the cascade needs, then cancel the server's blocked statement.
    const retry = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(retry.context);
    const started = await owned(db, owner.id);
    const lock = await db.connect();
    try {
      await lock.query("begin");
      const { rows: [{ pid }] } = await lock.query("select pg_backend_pid() as pid");
      await lock.query("select id from study_sessions where user_id=$1 for update", [owner.id]);
      const pending = retry.post("/api/auth/delete-user", request);
      await expect.poll(async () => (await db.query(
        "select pg_cancel_backend(pid) from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid],
      )).rows.length, { timeout: 30_000 }).toBeGreaterThan(0);
      expect((await pending).ok()).toBe(false);
    } finally {
      await lock.query("rollback");
      lock.release();
    }
    // Pending e-mail tokens are dropped before the transaction; everything else survives the failure.
    expect(await owned(db, owner.id)).toEqual({ ...started, verifications: 0 });
    expect((await owner.session())?.user.id).toBe(owner.id);

    // A new device: the refusals above used up this address's attempts for the minute.
    const phone = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(phone.context);
    const page = await phone.context.newPage();
    await page.goto("/configuracoes");
    const section = page.locator("#excluir");
    await section.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(section.getByText("Esta ação é permanente e não pode ser desfeita.")).toBeVisible();
    const confirm = section.getByRole("button", { name: "Excluir definitivamente" });
    await expect(confirm).toBeDisabled();
    await section.getByLabel("Senha atual").fill(`${owner.password}x`);
    await section.getByLabel("Digite EXCLUIR para confirmar").fill("EXCLUIR");
    await confirm.click();
    await expect(section.getByRole("alert").filter({ hasText: "Senha atual incorreta." })).toBeVisible();
    await section.getByLabel("Senha atual").fill(owner.password);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await confirm.click();
    await expect(page).toHaveURL(/\/login\?conta=excluida$/, { timeout: 30_000 });
    await expect(page.getByText("Sua conta e seus dados foram excluídos.")).toBeVisible();

    for (const count of Object.values(await owned(db, owner.id))) expect(count).toBe(0);
    expect((await db.query("select 1 from vocabulary_list_items where list_id=$1", [listId])).rows).toEqual([]);
    expect(await owned(db, other.id)).toEqual(otherBefore);
    expect((await other.session())?.user.id).toBe(other.id);
    expect(await catalog()).toBe(words);
    expect(await second.session()).toBeNull();
    expect((await second.context.request.get("/api/vocabulary/progress")).status()).toBe(401);
    expect((await second.post("/api/auth/delete-user", request)).status()).toBe(401);
    const gone = await signIn(browser, baseURL!, owner.email, owner.password);
    contexts.push(gone.context);
    expect(gone.status).toBe(401);

    // The other account deletes itself with two requests at once, naming someone else in the body.
    const bystander = await register(browser, baseURL!);
    users.push(bystander);
    contexts.push(bystander.context);
    const twice = await Promise.all([1, 2].map(() => other.post("/api/auth/delete-user",
      { password: other.password, confirmation: "EXCLUIR", userId: bystander.id })));
    const statuses = twice.map(response => response.status());
    expect(statuses).toContain(200);
    for (const status of statuses) expect([200, 400, 401]).toContain(status);
    for (const count of Object.values(await owned(db, other.id))) expect(count).toBe(0);
    expect((await owned(db, bystander.id)).users).toBe(1);
  } finally {
    await cleanUp(db, users, contexts);
  }
});

test("every table that points at a user is removed with the user", async () => {
  const db = await developmentDatabase();
  try {
    const { rows: keys } = await db.query(`
      select conrelid::regclass::text as "table", confdeltype as rule from pg_constraint
      where contype='f' and confrelid='public.users'::regclass order by 1
    `);
    const { rows: columns } = await db.query(`
      select table_name as "table" from information_schema.columns
      where table_schema='public' and column_name='user_id' order by 1
    `);
    expect(keys.map(key => key.table)).toEqual(columns.map(column => column.table));
    expect(keys.every(key => key.rule === "c")).toBe(true);
  } finally {
    await db.end();
  }
});
