import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

// The real auth configuration, guard and mail module run here. Only the two edges are replaced:
// the database (Better Auth's memory adapter) and the network (a fetch that keeps the message).
const { origin, store, background } = vi.hoisted(() => {
  const origin = "https://guessword.test";
  const background: (() => Promise<void>)[] = [];
  Object.assign(process.env, {
    NODE_ENV: "production", // Better Auth only enforces rate limits and origins as deployed here.
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID(),
    RESEND_API_KEY: "test-key-without-value",
    AUTH_EMAIL_FROM: "GuessWord <nao-responda@guessword.test>",
    CRON_SECRET: globalThis.crypto.randomUUID(),
  });
  // Vitest sets TEST, and Better Auth turns its origin checks off when it sees it.
  for (const name of ["TEST", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "VERCEL_ENV"]) delete process.env[name];
  const store: Record<string, Record<string, unknown>[]> = {
    user: [], session: [], account: [], verification: [], rateLimit: [], passwordResetRequest: [],
  };
  return { origin, store, background };
});

vi.mock("server-only", () => ({}));
// Work scheduled for after the response waits here until a test runs it, or drops it as a crash would.
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { background.push(task); } }));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@better-auth/drizzle-adapter", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(store) };
});

const { auth } = await import("@/server/auth");
const { GET: cron } = await import("@/app/api/cron/password-resets/route");

const MINUTE = 60_000;
const outbox: { to: string[]; link: URL }[] = [];
let providerStatus = 200;
let providerDelay = 0;
let addresses = 0;

beforeEach(() => {
  for (const rows of Object.values(store)) rows.length = 0;
  outbox.length = 0;
  providerStatus = 200;
  providerDelay = 0;
  background.length = 0;
  // Only the clock is controlled, so expiry and rate limit windows need no waiting.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "https://api.resend.com/emails") throw new Error("Unexpected network request in a test");
    if (providerDelay) await new Promise(resolve => setTimeout(resolve, providerDelay));
    const message = JSON.parse(String(init.body)) as { to: string[]; text: string };
    outbox.push({ to: message.to, link: new URL(message.text.match(/https:\S+/)![0]) });
    return Response.json({ id: randomUUID() }, { status: providerStatus });
  });
});

const advance = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);
const secret = () => `Gw-secret-${randomUUID()}`;
const tokenOf = (message: { link: URL }) => decodeURIComponent(message.link.hash.slice(1));

/** One device: its own cookies and its own address for the rate limit. */
function device() {
  const address = `198.18.0.${++addresses}`;
  let cookie = "";
  const send = async (path: string, data?: object, from = origin) => {
    const response = await auth.handler(new Request(`${origin}/api/auth${path}`, {
      method: data ? "POST" : "GET",
      headers: { origin: from, "x-forwarded-for": address, "content-type": "application/json", ...(cookie && { cookie }) },
      body: data && JSON.stringify(data),
    }));
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies.map(line => line.split(";")[0]).join("; ");
    return { status: response.status, body: await response.json(), cookies };
  };
  const signedIn = async () => Boolean((await send("/get-session")).body);
  return { send, signedIn };
}

async function register() {
  const client = device();
  const account = { email: `gw-mail-${randomUUID()}@example.com`, password: secret() };
  const response = await client.send("/sign-up/email", { ...account, name: "Conta de teste" });
  expect(response.status).toBe(200);
  return { ...client, ...account, id: response.body.user.id as string };
}

async function signIn(email: string, password: string) {
  const client = device();
  return { ...client, status: (await client.send("/sign-in/email", { email, password })).status };
}

const queued = () => store.passwordResetRequest;
const runBackground = async () => { for (const task of background.splice(0)) await task(); };
const askReset = (email: string) => device().send("/request-password-reset", { email });
/** Asks for recovery and lets the work after the response happen. */
const requestReset = async (email: string) => { const response = await askReset(email); await runBackground(); return response; };
const runCron = async (secret = process.env.CRON_SECRET) => {
  const response = await cron(new Request(`${origin}/api/cron/password-resets`, { headers: { authorization: `Bearer ${secret}` } }));
  return { status: response.status, body: await response.json() };
};
const reset = (token: string, newPassword: string) => device().send("/reset-password", { token, newPassword });
const confirm = (token: string) => device().send(`/verify-email?token=${encodeURIComponent(token)}`);
const verified = (id: string) => store.user.find(user => user.id === id)?.emailVerified;

it("answers a recovery request before doing anything that depends on the account", async () => {
  const owner = await register();
  providerDelay = 300;
  const answers = [];
  for (const email of [owner.email, `gw-mail-${randomUUID()}@example.com`]) {
    answers.push(await askReset(email));
    // The whole effect of the request is one row, of the same shape for both.
    expect(queued()).toEqual([{ id: expect.any(String), email, status: "pending", attempts: 0,
      nextAttemptAt: expect.any(Date), createdAt: expect.any(Date) }]);
    expect([outbox.length, store.verification.length]).toEqual([0, 0]);
    queued().length = 0;
  }
  expect(answers[0].status).toBe(200);
  expect(answers[1]).toEqual(answers[0]);
  expect((await askReset("sem-arroba")).status).toBe(400);
  expect(queued()).toHaveLength(0);
});

it("delivers only to existing accounts and keeps no trace of the other addresses", async () => {
  const owner = await register();
  await requestReset(`gw-mail-${randomUUID()}@example.com`);
  expect([outbox.length, store.verification.length, queued().length]).toEqual([0, 0, 0]);
  await requestReset(owner.email.toUpperCase());
  expect(outbox.map(message => message.to)).toEqual([[owner.email]]);
  expect([store.verification.length, queued().length]).toEqual([1, 0]);
});

it("keeps a request that the provider refused and delivers it later", async () => {
  const owner = await register();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  providerStatus = 500;
  const refused = await requestReset(owner.email);
  expect(refused).toEqual(await askReset("ninguem@example.com"));
  background.length = 0;
  const [kept] = queued().filter(row => row.email === owner.email);
  expect(kept).toMatchObject({ status: "pending", attempts: 1 });
  const token = tokenOf(outbox[0]);
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();
  expect(logged).toContain(String(kept.id));
  expect([owner.email, token, "Mail provider"].some(value => logged.includes(value))).toBe(false);

  providerStatus = 200;
  outbox.length = 0;
  await runCron(); // Not due yet, apart from the unknown address.
  expect(outbox).toHaveLength(0);
  advance(MINUTE + 1000);
  expect((await runCron()).body).toMatchObject({ claimed: 1, retrying: 0, failed: 0 });
  expect(queued()).toHaveLength(0);
  expect((await reset(tokenOf(outbox[0]), secret())).status).toBe(200);
});

it("recovers requests whose background work never ran or died halfway", async () => {
  const owner = await register();
  await askReset(owner.email);
  background.length = 0; // The instance stopped right after answering.
  expect((await runCron()).body.claimed).toBe(1);
  expect(outbox).toHaveLength(1);

  // Claimed, and then nothing: the state a killed worker leaves.
  await askReset(owner.email);
  background.length = 0;
  Object.assign(queued()[0], { attempts: 1, nextAttemptAt: new Date(Date.now() + 2 * MINUTE) });
  expect((await runCron()).body.claimed).toBe(0);
  advance(2 * MINUTE + 1000);
  expect((await runCron()).body.claimed).toBe(1);
  expect(outbox).toHaveLength(2);
  expect(queued()).toHaveLength(0);
});

it("sends one message when two workers find the same request", async () => {
  const owner = await register();
  await askReset(owner.email);
  providerDelay = 50;
  await Promise.all([runBackground(), runCron(), runCron()]);
  expect(outbox).toHaveLength(1);
});

it("gives up after five attempts, keeps the request for a week, and can be told to try again", async () => {
  const owner = await register();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  providerStatus = 500;
  await requestReset(owner.email);
  for (let run = 0; run < 6; run++) { advance(121 * MINUTE); await runCron(); }
  log.mockRestore();
  expect(outbox).toHaveLength(5);
  expect(queued()).toMatchObject([{ status: "failed", attempts: 5 }]);

  providerStatus = 200;
  const failed = { ...queued()[0] };
  Object.assign(queued()[0], { status: "pending", attempts: 0 }); // The documented operator action.
  expect((await runCron()).body.claimed).toBe(1);
  expect([outbox.length, queued().length]).toEqual([6, 0]);

  queued().push(failed);
  advance(8 * 24 * 60 * MINUTE);
  expect((await runCron()).body.purged).toBe(1);
  expect(queued()).toHaveLength(0);
});

it("processes the queue only for callers with the secret", async () => {
  await askReset((await register()).email);
  for (const wrong of ["", "errado", "undefined"]) expect((await runCron(wrong)).status).toBe(401);
  const configured = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  expect((await runCron("undefined")).status).toBe(401);
  expect((await runCron("")).status).toBe(401);
  process.env.CRON_SECRET = configured;
  expect([outbox.length, queued().length]).toEqual([0, 1]);
});

it("removes waiting recovery requests with the account", async () => {
  const owner = await register();
  await askReset(owner.email);
  expect((await owner.send("/delete-user", { password: owner.password, confirmation: "EXCLUIR" })).status).toBe(200);
  expect([store.user.length, queued().length]).toEqual([0, 0]);
});

it("resets the password once and ends every earlier session", async () => {
  const owner = await register();
  const other = await register();
  const second = await signIn(owner.email, owner.password);
  expect(second.status).toBe(200);
  expect(await owner.signedIn()).toBe(true);

  await requestReset(owner.email);
  const { link } = outbox[0];
  expect(link.origin + link.pathname + link.search).toBe(`${origin}/redefinir`);
  const token = tokenOf(outbox[0]);

  // Refused attempts do not use up the token.
  expect((await reset(randomUUID(), secret())).body.code).toBe("INVALID_TOKEN");
  expect((await reset(token, "curta")).status).toBe(400);
  expect(await second.signedIn()).toBe(true);

  const next = secret();
  expect((await reset(token, next)).status).toBe(200);
  for (const session of [owner, second]) expect(await session.signedIn()).toBe(false);
  expect(await other.signedIn()).toBe(true);
  expect((await signIn(owner.email, owner.password)).status).toBe(401);
  const current = await signIn(owner.email, next);
  expect(current.status).toBe(200);

  const reused = await reset(token, secret());
  expect(reused.status).toBe(400);
  expect(reused.body.code).toBe("INVALID_TOKEN");
  expect(await current.signedIn()).toBe(true);
  expect((await signIn(owner.email, next)).status).toBe(200);
});

it("accepts a recovery token used by two requests at once only one time", async () => {
  const owner = await register();
  await requestReset(owner.email);
  const token = tokenOf(outbox[0]);
  const attempts = await Promise.all([reset(token, secret()), reset(token, secret())]);
  expect(attempts.map(attempt => attempt.status).sort()).toEqual([200, 400]);
});

it("refuses a recovery token after 30 minutes", async () => {
  const owner = await register();
  await requestReset(owner.email);
  await requestReset(owner.email);
  advance(29 * MINUTE);
  const next = secret();
  expect((await reset(tokenOf(outbox[0]), next)).status).toBe(200);
  advance(2 * MINUTE);
  const late = await reset(tokenOf(outbox[1]), secret());
  expect(late.status).toBe(400);
  expect(late.body.code).toBe("INVALID_TOKEN");
  expect((await signIn(owner.email, next)).status).toBe(200);
});

it("confirms the e-mail only through the link that was sent", async () => {
  const owner = await register();
  const other = await register();
  expect(outbox).toHaveLength(0); // Signing up sends nothing.
  expect(verified(owner.id)).toBe(false);

  // Known, unknown or malformed: without a session every address gets the same refusal.
  const anonymous = [];
  for (const email of [owner.email, `gw-mail-${randomUUID()}@example.com`, 1]) anonymous.push(await device().send("/send-verification-email", { email }));
  expect(anonymous[0].status).toBe(401);
  expect(anonymous).toEqual([anonymous[0], anonymous[0], anonymous[0]]);
  for (const email of [owner.email, `gw-mail-${randomUUID()}@example.com`, 1]) {
    const mismatch = await other.send("/send-verification-email", { email });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.code).toBe("EMAIL_MISMATCH");
  }
  expect(outbox).toHaveLength(0);

  // The address comes from the session; an account named in the body is ignored.
  expect((await owner.send("/send-verification-email", { userId: other.id })).status).toBe(200);
  expect(outbox.map(message => message.to)).toEqual([[owner.email]]);
  const { link } = outbox[0];
  expect(link.origin + link.pathname + link.search).toBe(`${origin}/confirmar-email`);
  const token = tokenOf(outbox[0]);

  // Not a token, and the real one with its content or its signature changed.
  const [header, payload, signature] = token.split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  const forged = Buffer.from(JSON.stringify({ ...claims, email: other.email, userId: other.id })).toString("base64url");
  for (const invalid of [randomUUID(), [header, forged, signature].join("."), [header, payload, "A".repeat(43)].join(".")]) {
    const refused = await confirm(invalid);
    expect(refused.status).toBe(401);
    expect(refused.body.code).toBe("INVALID_TOKEN");
  }
  expect([verified(owner.id), verified(other.id)]).toEqual([false, false]);

  const confirmed = await confirm(token);
  expect(confirmed.status).toBe(200);
  expect([verified(owner.id), verified(other.id)]).toEqual([true, false]);

  // The token is signed, not stored: using it again succeeds, changes nothing and signs nobody in.
  const before = structuredClone(store.user);
  const reused = await confirm(token);
  expect(reused.status).toBe(200);
  expect(reused.body).toEqual({ status: true, user: null });
  expect([confirmed.cookies, reused.cookies]).toEqual([[], []]);
  expect(store.user).toEqual(before);
});

it("refuses a confirmation token after one hour", async () => {
  const [early, late] = [await register(), await register()];
  for (const owner of [early, late]) await owner.send("/send-verification-email", { email: owner.email });
  advance(59 * MINUTE);
  expect((await confirm(tokenOf(outbox[0]))).status).toBe(200);
  advance(2 * MINUTE);
  const refused = await confirm(tokenOf(outbox[1]));
  expect(refused.status).toBe(401);
  expect(refused.body.code).toBe("TOKEN_EXPIRED");
  expect([verified(early.id), verified(late.id)]).toEqual([true, false]);
});

it("tells the owner that confirmation is unavailable without saying why, and allows another try", async () => {
  const owner = await register();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  providerStatus = 500;
  const refused = await owner.send("/send-verification-email", {});
  expect(refused.status).toBe(503);
  expect(refused.body).toEqual({ code: "MAIL_UNAVAILABLE", message: "O envio de e-mails está indisponível no momento." });
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();
  expect([owner.email, tokenOf(outbox[0])].some(value => logged.includes(value))).toBe(false);
  providerStatus = 200;
  expect((await owner.send("/send-verification-email", {})).status).toBe(200);
  expect((await confirm(tokenOf(outbox[1]))).status).toBe(200);
  const again = await owner.send("/send-verification-email", {});
  expect(again.status).toBe(400);
  expect(again.body.code).toBe("EMAIL_ALREADY_VERIFIED");
});

it.each(["/request-password-reset", "/send-verification-email"])("allows three calls per minute to %s", async path => {
  const owner = await register();
  const call = async () => (await owner.send(path, { email: owner.email })).status;
  expect([await call(), await call(), await call(), await call()]).toEqual([200, 200, 200, 429]);
  await runBackground();
  expect(outbox).toHaveLength(3);
  // Another address has its own allowance, and this one recovers after the window.
  const elsewhere = await signIn(owner.email, owner.password);
  expect((await elsewhere.send(path, { email: owner.email })).status).toBe(200);
  advance(MINUTE + 1000);
  expect(await call()).toBe(200);
});

it("refuses a request that carries a session from another site", async () => {
  const owner = await register();
  const refused = await owner.send("/send-verification-email", { email: owner.email }, "https://example.invalid");
  expect(refused.status).toBe(403);
  expect(outbox).toHaveLength(0);
});
