import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "@neondatabase/serverless";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The queue on the real development branch: GUESSWORD_NEON_INTEGRATION=1 npx vitest run <this file>.
// Nothing is sent, because the provider is replaced. The clock is real: instead of waiting, the
// tests move the dates of their own rows, so that no clean-up in the application sees a false date.
const { enabled, origin, background } = await vi.hoisted(async () => {
  const enabled = process.env.GUESSWORD_NEON_INTEGRATION === "1";
  const origin = "https://guessword.test";
  if (enabled) {
    // Not "production": there, rate limiting would delete expired rows that belong to others.
    Object.assign(process.env, { NODE_ENV: "development" });
    const { loadEnvConfig } = await import("@next/env");
    loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
    Object.assign(process.env, {
      BETTER_AUTH_URL: origin, RESEND_API_KEY: "test-key-without-value",
      AUTH_EMAIL_FROM: "GuessWord <nao-responda@guessword.test>", CRON_SECRET: globalThis.crypto.randomUUID(),
    });
  }
  return { enabled, origin, background: [] as (() => Promise<void>)[] };
});
vi.mock("server-only", () => ({}));
// This branch keeps expired rows of other accounts. The clean-up is covered in mail-flows.test.ts.
vi.mock("@/server/auth/expired-access", () => ({ purgeExpiredAccess: async () => 0 }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { background.push(task); } }));

const MINUTE = 60_000;
const emails: string[] = [];
const outbox: { to: string; token: string; key: string }[] = [];
let provider: () => Promise<Response>;
const accept = async () => Response.json({ id: randomUUID() });
const refuse = async () => Response.json({}, { status: 500 });

/** One server instance: its own modules and its own PostgreSQL connection. */
async function instance() {
  delete (globalThis as { guessWordNeonPool?: unknown }).guessWordNeonPool;
  vi.resetModules();
  const { pool } = await import("@/server/db/client");
  const { auth } = await import("@/server/auth");
  const { deliverPasswordResets } = await import("@/server/auth/password-reset-queue");
  const { GET } = await import("@/app/api/cron/password-resets/route");
  const post = (path: string, body: object, cookie = "") => auth.handler(new Request(`${origin}/api/auth${path}`, {
    method: "POST", headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  return {
    pool, post,
    work: async () => deliverPasswordResets(await auth.$context),
    cron: async (secret = process.env.CRON_SECRET) => {
      const response = await GET(new Request(`${origin}/api/cron/password-resets`, { headers: { authorization: `Bearer ${secret}` } }));
      return { status: response.status, body: await response.json() };
    },
  };
}

describe.skipIf(!enabled)("password recovery queue on PostgreSQL", { timeout: 60_000 }, () => {
  let db: Pool;
  let workers: Awaited<ReturnType<typeof instance>>[] = [];
  let authorised = false;

  const newEmail = () => { const email = `gw-queue-${randomUUID()}@example.com`; emails.push(email); return email; };
  const register = async () => {
    const email = newEmail();
    expect((await workers[0].post("/sign-up/email", { email, password: `Gw-secret-${randomUUID()}`, name: "Conta de teste" })).status).toBe(200);
    return email;
  };
  const ask = async (email: string) => {
    const response = await workers[0].post("/request-password-reset", { email });
    return { status: response.status, body: await response.json() };
  };
  const rows = async (email: string) => (await db.query("select * from password_reset_requests where email=$1", [email])).rows;
  const makeDue = (email: string) => db.query("update password_reset_requests set next_attempt_at=$2 where email=$1", [email, new Date(Date.now() - 1000)]);
  const cleanUp = async () => {
    await db.query("delete from verifications where value in (select id from users where email = any($1))", [emails]);
    await db.query("delete from password_reset_requests where email = any($1)", [emails]);
    await db.query("delete from users where email = any($1)", [emails]);
  };

  beforeAll(async () => {
    db = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED, max: 2 });
    // The workers write through DATABASE_URL, so that connection is checked as well.
    const pooled = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    try {
      for (const connection of [db, pooled]) {
        const { rows: [target] } = await connection.query(
          "select current_database()='neondb' and current_setting('neon.branch_id', true)='br-holy-shape-b6jokil2' as allowed");
        if (!target.allowed) throw new Error("Unexpected database");
      }
    } finally {
      await pooled.end();
    }
    // Workers take whatever is due, so requests from anyone else must not be there.
    if ((await db.query("select 1 from password_reset_requests limit 1")).rowCount) throw new Error("The queue is in use");
    authorised = true;
    workers = [await instance(), await instance(), await instance()];
    // The application uses the Neon pooler, which only separates connections that are busy together.
    const pids = await Promise.all(workers.map(async ({ pool }) => (await pool.query("select pg_backend_pid() as pid, pg_sleep(2)")).rows[0].pid));
    expect(new Set(pids).size).toBe(3);
    vi.spyOn(console, "error").mockImplementation(() => {});
  }, 60_000);

  beforeEach(async () => {
    await cleanUp();
    outbox.length = background.length = 0;
    provider = accept;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url !== "https://api.resend.com/emails") throw new Error("Unexpected network request in a test");
      const message = JSON.parse(String(init.body)) as { to: string[]; text: string };
      const link = new URL(message.text.match(/https:\S+/)![0]);
      outbox.push({ to: message.to[0], token: decodeURIComponent(link.hash.slice(1)), key: new Headers(init.headers).get("idempotency-key")! });
      return provider();
    });
  });

  afterAll(async () => {
    if (authorised) {
      await cleanUp();
      const { rows: [left] } = await db.query(`select (select count(*) from users where email = any($1))::int
        + (select count(*) from password_reset_requests where email = any($1))::int as total`, [emails]);
      expect(left.total).toBe(0);
    }
    await Promise.all(workers.map(({ pool }) => pool.end()));
    await db.end();
  });

  it("stores the same row for any address, and delivers only to the account", async () => {
    const [owner, stranger] = [await register(), newEmail()];
    const answers = [await ask(owner), await ask(stranger)];
    expect(answers[0].status).toBe(200);
    expect(answers[1]).toEqual(answers[0]);
    for (const email of [owner, stranger]) {
      expect(await rows(email)).toEqual([{ id: expect.any(String), email, status: "pending", attempts: 0,
        next_attempt_at: expect.any(Date), created_at: expect.any(Date) }]);
    }
    expect(outbox).toHaveLength(0);
    for (const task of background.splice(0)) await task();
    expect(outbox.map(message => message.to)).toEqual([owner]);
    expect([await rows(owner), await rows(stranger)]).toEqual([[], []]);
  });

  it("lets PostgreSQL give a contested request to one worker only", async () => {
    const owner = await register();
    await ask(owner);
    // Hold the row until both workers have read it as pending and are waiting to claim it.
    const holder: PoolClient = await db.connect();
    let running: Promise<{ claimed: number }[]> | undefined;
    try {
      await holder.query("begin");
      await holder.query("select 1 from password_reset_requests where email=$1 for update", [owner]);
      running = Promise.all([workers[0].work(), workers[1].work()]);
      // From another connection: inside a transaction, pg_stat_activity does not change.
      await vi.waitFor(async () => expect((await db.query(`select count(*)::int as waiting from pg_stat_activity
        where cardinality(pg_blocking_pids(pid)) > 0 and query like 'update "password_reset_requests"%'`)).rows[0].waiting).toBe(2),
      { timeout: 20_000, interval: 200 });
      await holder.query("commit");
    } finally {
      await holder.query("rollback");
      holder.release();
      await running; // Also after a failure, so that nothing is written after the clean-up.
    }
    const results = await running!;
    expect(results.map(result => result.claimed).sort()).toEqual([0, 1]);
    expect(outbox).toHaveLength(1);
    expect(await rows(owner)).toEqual([]);
  });

  it("shares a backlog between three workers without repeating or losing a request", async () => {
    const strangers = Array.from({ length: 4 }, newEmail);
    const owners = [await register(), await register(), await register()];
    for (const email of [...owners, ...strangers]) await ask(email);
    const runs = await Promise.all(workers.map(({ cron }) => cron()));
    expect(runs.reduce((sum, run) => sum + run.body.claimed, 0)).toBe(7);
    expect(outbox.map(message => message.to).sort()).toEqual([...owners].sort());
    for (const email of [...owners, ...strangers]) expect(await rows(email)).toEqual([]);
  });

  it("finishes the request of a worker that stopped halfway, with the same message", async () => {
    const owner = await register();
    await ask(owner);
    provider = () => new Promise(() => {}); // The worker never comes back from the provider.
    void workers[2].work();
    await vi.waitFor(() => expect(outbox).toHaveLength(1), { timeout: 20_000 });
    const [held] = await rows(owner);
    expect(held).toMatchObject({ status: "pending", attempts: 1 });
    expect(held.next_attempt_at.getTime() - Date.now()).toBeGreaterThan(MINUTE);
    expect(JSON.stringify(held)).not.toContain(outbox[0].token);

    provider = accept;
    expect((await workers[0].cron()).body.claimed).toBe(0); // Still reserved.
    await makeDue(owner);
    const twice = await Promise.all([workers[0].cron(), workers[1].cron()]);
    expect(twice[0].body.claimed + twice[1].body.claimed).toBe(1);
    expect(outbox).toHaveLength(2);
    expect(outbox[1]).toEqual(outbox[0]); // Same link and key: the provider sends it once.
    expect(await rows(owner)).toEqual([]);

    // The link works once, also when two connections use it together.
    const { token } = outbox[0];
    const used = await Promise.all([0, 1].map(index => workers[index].post("/reset-password", { token, newPassword: `Gw-secret-${randomUUID()}` })));
    expect(used.map(response => response.status).sort()).toEqual([200, 400]);
  });

  it("counts attempts, waits longer each time, gives up, and accepts one more by hand", async () => {
    const owner = await register();
    await ask(owner);
    provider = refuse;
    for (const [index, wait] of [1, 5, 25, 115].entries()) {
      const before = Date.now();
      expect((await workers[index % 2].cron()).body).toMatchObject({ claimed: 1, retrying: 1, failed: 0 });
      const [row] = await rows(owner);
      expect(row).toMatchObject({ status: "pending", attempts: index + 1 });
      expect(row.next_attempt_at.getTime()).toBeGreaterThanOrEqual(before + wait * MINUTE);
      expect(row.next_attempt_at.getTime()).toBeLessThanOrEqual(Date.now() + wait * MINUTE);
      expect(outbox.some(({ token }) => JSON.stringify(row).includes(token))).toBe(false);
      expect((await workers[0].cron()).body.claimed).toBe(0);
      await makeDue(owner);
    }
    expect((await workers[0].cron()).body).toMatchObject({ claimed: 1, retrying: 0, failed: 1 });
    expect(await rows(owner)).toMatchObject([{ status: "failed", attempts: 5 }]);
    await makeDue(owner);
    expect((await workers[1].cron()).body).toMatchObject({ claimed: 0, purged: 0 });

    // The documented operator action, limited to this row.
    provider = accept;
    await db.query("update password_reset_requests set status='pending', next_attempt_at=now() - interval '1 minute' where status='failed' and email=$1", [owner]);
    expect((await workers[1].cron()).body).toMatchObject({ claimed: 1, retrying: 0, failed: 0 });
    expect(await rows(owner)).toEqual([]);
  });

  it("deletes the waiting requests of an account together with it, and no others", async () => {
    const [email, other] = [newEmail(), await register()];
    const password = `Gw-secret-${randomUUID()}`;
    const joined = await workers[0].post("/sign-up/email", { email, password, name: "Conta de teste" });
    const cookie = joined.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    for (const address of [email, other]) await ask(address);
    expect((await workers[1].post("/delete-user", { password, confirmation: "EXCLUIR" }, cookie)).status).toBe(200);
    expect((await db.query("select 1 from users where email=$1", [email])).rowCount).toBe(0);
    expect([(await rows(email)).length, (await rows(other)).length]).toEqual([0, 1]);
  });

  it("removes a failed request only after a week, and only for callers with the secret", async () => {
    const [recent, old] = [newEmail(), newEmail()];
    for (const [email, days] of [[recent, 6], [old, 8]] as const) {
      await db.query(`insert into password_reset_requests (id, email, status, attempts, next_attempt_at, created_at)
        values ($1, $2, 'failed', 5, now(), now() - make_interval(days => $3))`, [randomUUID(), email, days]);
    }
    expect((await workers[0].cron("errado")).status).toBe(401);
    expect(await rows(old)).toHaveLength(1);
    expect((await workers[0].cron()).body.purged).toBe(1);
    expect([(await rows(recent)).length, (await rows(old)).length]).toEqual([1, 0]);
  });
});
