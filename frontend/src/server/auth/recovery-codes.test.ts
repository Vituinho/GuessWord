import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { formatRecoveryCode, normalizeRecoveryCode } from "@/domain/account/recovery-codes";

// The real auth configuration, without a mail provider. Only the database is replaced.
const { origin, store } = vi.hoisted(() => {
  const origin = "https://guessword.test";
  Object.assign(process.env, {
    NODE_ENV: "production", // Better Auth only enforces rate limits and origins as deployed here.
    BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID(),
  });
  for (const name of ["TEST", "RESEND_API_KEY", "AUTH_EMAIL_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "VERCEL_ENV"]) delete process.env[name];
  const store: Record<string, Record<string, unknown>[]> = {
    user: [], session: [], account: [], verification: [], rateLimit: [], passwordResetRequest: [], recoveryCode: [],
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

let addresses = 0;
beforeEach(() => {
  for (const rows of Object.values(store)) rows.length = 0;
  vi.stubGlobal("fetch", async () => { throw new Error("Recovery with codes must not use the network"); });
});

function device() {
  const address = `198.18.1.${++addresses}`;
  let cookie = "";
  return async (path: string, data?: object, from = origin) => {
    const response = await auth.handler(new Request(`${origin}/api/auth${path}`, {
      method: data ? "POST" : "GET",
      headers: { origin: from, "x-forwarded-for": address, "content-type": "application/json", ...(cookie && { cookie }) },
      body: data && JSON.stringify(data),
    }));
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies.map(line => line.split(";")[0]).join("; ");
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, body: text ? JSON.parse(text) : null };
  };
}
const secret = () => `Gw-secret-${randomUUID()}`;
async function register() {
  const send = device();
  const account = { email: `gw-code-${randomUUID()}@example.com`, password: secret() };
  const { status, body } = await send("/sign-up/email", { ...account, name: "Conta de teste" });
  expect(status).toBe(200);
  const generate = async (password = account.password) => send("/recovery-codes/generate", { password });
  return { ...account, id: body.user.id as string, send, generate };
}
const recover = (email: string, code: string, newPassword = secret()) => device()("/recovery-codes/recover", { email, code, newPassword });
const signIn = async (email: string, password: string) => (await device()("/sign-in/email", { email, password })).status;

it("creates ten random codes, stores only hashes and shows the codes once", async () => {
  const owner = await register();
  const made = await owner.generate();
  const { codes } = made.body as { codes: string[] };
  expect(made.status).toBe(200);
  expect(made.headers.get("cache-control")).toBe("no-store");
  expect(new Set(codes).size).toBe(10);
  for (const code of codes) expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(store.recoveryCode).toHaveLength(10);
  for (const row of store.recoveryCode) expect(row).toEqual({ id: expect.any(String), userId: owner.id, codeHash: expect.stringMatching(/^[0-9a-f]{64}$/), createdAt: expect.any(Date) });
  const kept = JSON.stringify(store);
  for (const code of codes) { expect(kept).not.toContain(code); expect(kept).not.toContain(normalizeRecoveryCode(code)); }
  // No other answer brings them back.
  for (const path of ["/get-session", "/list-sessions", "/list-accounts"]) expect((await owner.send(path)).text).not.toMatch(/codeHash|recovery/i);
});

it("creates codes only for a signed-in person who repeats the password, from this site", async () => {
  const owner = await register();
  expect((await device()("/recovery-codes/generate", { password: owner.password })).status).toBe(401);
  expect((await owner.send("/recovery-codes/generate", {})).status).toBe(400);
  expect((await owner.generate(secret())).body.code).toBe("INVALID_PASSWORD");
  expect((await owner.send("/recovery-codes/generate", { password: owner.password }, "https://example.invalid")).status).toBe(403);
  expect(store.recoveryCode).toHaveLength(0);
});

it("sets the new password with a code, signs every device out and spends only that code", async () => {
  const owner = await register();
  const { codes } = (await owner.generate()).body;
  const other = await register();
  expect(await signIn(owner.email, owner.password)).toBe(200);
  store.verification.push({ id: "link", identifier: "reset-password:earlier", value: owner.id, expiresAt: new Date(Date.now() + 60_000) });
  const next = secret();
  // As people retype it: lower case, spaces, and the letters that look like digits.
  const typed = ` ${codes[3].toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")} `;
  const done = await recover(owner.email.toUpperCase(), typed, next);
  expect([done.status, done.body]).toEqual([200, { status: true }]);
  expect(done.headers.getSetCookie()).toEqual([]);
  expect((await owner.send("/get-session")).body).toBeNull();
  expect(store.session.map(row => row.userId)).toEqual([other.id]);
  expect(store.verification).toEqual([]);
  expect(await signIn(owner.email, owner.password)).toBe(401);
  expect(await signIn(owner.email, next)).toBe(200);
  expect(store.recoveryCode).toHaveLength(9);
  expect((await recover(owner.email, codes[3])).body.code).toBe("INVALID_RECOVERY");
  expect((await recover(owner.email, codes[4])).status).toBe(200);
  expect(await signIn(other.email, other.password)).toBe(200);
});

it("lets only one of several simultaneous requests use a code", async () => {
  const owner = await register();
  const { codes } = (await owner.generate()).body;
  const results = await Promise.all([1, 2, 3].map(() => recover(owner.email, codes[0])));
  expect(results.map(result => result.status).sort()).toEqual([200, 400, 400]);
});

it("replaces every earlier code when new ones are created", async () => {
  const owner = await register();
  const first = (await owner.generate()).body.codes;
  const second = (await owner.generate()).body.codes;
  expect(store.recoveryCode).toHaveLength(10);
  expect((await recover(owner.email, first[0])).status).toBe(400);
  expect((await recover(owner.email, second[0])).status).toBe(200);
});

it("answers alike for unknown addresses, wrong, foreign and used codes, with the same work", async () => {
  const owner = await register();
  const { codes } = (await owner.generate()).body;
  const other = await register();
  const others = (await other.generate()).body.codes;
  expect((await recover(owner.email, codes[0])).status).toBe(200);
  const { adapter, password } = await auth.$context;
  const reads = vi.spyOn(adapter, "findOne");
  const hashing = vi.spyOn(password, "hash");
  const answers = [];
  const work = [];
  for (const [email, code] of [[`gw-${randomUUID()}@example.com`, codes[1]], [owner.email, "0000-0000-0000-0000"], [owner.email, others[0]], [owner.email, codes[0]], [owner.email, "x"]]) {
    reads.mockClear();
    const { status, text } = await recover(email, code);
    answers.push(`${status} ${text}`);
    work.push(reads.mock.calls.map(([query]) => query.model).join());
  }
  expect(new Set(answers).size).toBe(1);
  expect(answers[0]).toMatch(/^400 .*INVALID_RECOVERY/);
  expect(new Set(work).size).toBe(1);
  expect(hashing).not.toHaveBeenCalled();
  // A weak password is refused before the account is looked up.
  const weak = await Promise.all([owner.email, "nobody@example.com"].map(email => recover(email, codes[1], "somenteletras")));
  expect(weak.map(({ body }) => body.code)).toEqual(["WEAK_PASSWORD", "WEAK_PASSWORD"]);
  expect(weak[0].text).toBe(weak[1].text);
  expect(store.recoveryCode).toHaveLength(19);
  vi.restoreAllMocks();
});

it("changes nothing when the password cannot be stored", async () => {
  const owner = await register();
  const { codes } = (await owner.generate()).body;
  const credential = store.account.find(row => row.userId === owner.id)!;
  store.account.length = 0;
  expect((await recover(owner.email, codes[0])).status).toBe(400);
  store.account.push(credential);
  expect(await signIn(owner.email, owner.password)).toBe(200);
  expect(store.recoveryCode).toHaveLength(10);
});

it("limits both routes to five requests a minute for each network address", async () => {
  const owner = await register();
  const stranger = device();
  const guesses = [];
  for (let i = 0; i < 6; i++) guesses.push((await stranger("/recovery-codes/recover", { email: owner.email, code: "0", newPassword: secret() })).status);
  expect(guesses).toEqual([400, 400, 400, 400, 400, 429]);
  const attempts = [];
  for (let i = 0; i < 6; i++) attempts.push((await owner.generate(secret())).status);
  expect(attempts).toEqual([400, 400, 400, 400, 400, 429]);
});

it("reads a code however it is typed", () => {
  expect(formatRecoveryCode("0123456789ABCDEF")).toBe("0123-4567-89AB-CDEF");
  expect(normalizeRecoveryCode(" oI2l-4567 89ab_cdef ")).toBe("0121456789ABCDEF");
});
