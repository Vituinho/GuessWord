import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

// The real auth configuration, guard and mail module run here. Only the two edges are replaced:
// the database (Better Auth's memory adapter) and the network (a fetch that keeps the message).
const { origin, store } = vi.hoisted(() => {
  const origin = "https://guessword.test";
  Object.assign(process.env, {
    NODE_ENV: "production", // Better Auth only enforces rate limits and origins as deployed here.
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID(),
    RESEND_API_KEY: "test-key-without-value",
    AUTH_EMAIL_FROM: "GuessWord <nao-responda@guessword.test>",
  });
  // Vitest sets TEST, and Better Auth turns its origin checks off when it sees it.
  for (const name of ["TEST", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "VERCEL_ENV"]) delete process.env[name];
  const store: Record<string, Record<string, unknown>[]> = {
    user: [], session: [], account: [], verification: [], rateLimit: [],
  };
  return { origin, store };
});

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@better-auth/drizzle-adapter", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(store) };
});

const { auth } = await import("@/server/auth");

const MINUTE = 60_000;
const outbox: { to: string[]; link: URL }[] = [];
let providerStatus = 200;
let addresses = 0;

beforeEach(() => {
  for (const rows of Object.values(store)) rows.length = 0;
  outbox.length = 0;
  providerStatus = 200;
  // Only the clock is controlled, so expiry and rate limit windows need no waiting.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "https://api.resend.com/emails") throw new Error("Unexpected network request in a test");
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

const requestReset = (email: string) => device().send("/request-password-reset", { email });
const reset = (token: string, newPassword: string) => device().send("/reset-password", { token, newPassword });
const confirm = (token: string) => device().send(`/verify-email?token=${encodeURIComponent(token)}`);
const verified = (id: string) => store.user.find(user => user.id === id)?.emailVerified;

it("answers a recovery request the same way whether or not the account exists", async () => {
  const owner = await register();
  const known = await requestReset(owner.email);
  const unknown = await requestReset(`gw-mail-${randomUUID()}@example.com`);
  expect(known.status).toBe(200);
  expect(unknown).toEqual(known);
  expect(outbox.map(message => message.to)).toEqual([[owner.email]]);
  expect(store.verification).toHaveLength(1);

  // A provider failure must not tell them apart either.
  providerStatus = 500;
  expect(await requestReset(owner.email)).toEqual(known);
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

  const mismatch = await other.send("/send-verification-email", { email: owner.email });
  expect(mismatch.status).toBe(400);
  expect(outbox).toHaveLength(0);

  expect((await owner.send("/send-verification-email", { email: owner.email })).status).toBe(200);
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

it.each(["/request-password-reset", "/send-verification-email"])("allows three calls per minute to %s", async path => {
  const owner = await register();
  const call = async () => (await owner.send(path, { email: owner.email })).status;
  expect([await call(), await call(), await call(), await call()]).toEqual([200, 200, 200, 429]);
  expect(outbox).toHaveLength(3);
  // Another address has its own allowance, and this one recovers after the window.
  expect((await device().send(path, { email: owner.email })).status).toBe(200);
  advance(MINUTE + 1000);
  expect(await call()).toBe(200);
});

it("refuses a request that carries a session from another site", async () => {
  const owner = await register();
  const refused = await owner.send("/send-verification-email", { email: owner.email }, "https://example.invalid");
  expect(refused.status).toBe(403);
  expect(outbox).toHaveLength(0);
});
