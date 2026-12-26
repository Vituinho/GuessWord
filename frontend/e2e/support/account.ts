// Synthetic accounts on the development branch, always removed by the test that creates them.
import { randomInt, randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { expect, type Browser, type BrowserContext } from "@playwright/test";

export const password = () => `Gw-secret-${randomUUID()}`;

/** One device: its own cookies and its own address for the persisted rate limit. */
export async function device(browser: Browser, baseURL: string) {
  const context = await browser.newContext({
    baseURL, viewport: { width: 375, height: 812 },
    extraHTTPHeaders: { "x-forwarded-for": `198.18.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  const post = (path: string, data: object, origin: string | null = baseURL) =>
    context.request.post(path, { data, headers: origin ? { origin } : {} });
  const session = async () => (await context.request.get("/api/auth/get-session")).json();
  return { context, post, session };
}

export async function register(browser: Browser, baseURL: string) {
  const client = await device(browser, baseURL);
  const account = { email: `gw-account-${randomUUID()}@example.com`, password: password() };
  const response = await client.post("/api/auth/sign-up/email", { ...account, name: "Conta de teste" });
  expect(response.status()).toBe(200);
  return { ...client, ...account, id: (await response.json()).user.id as string };
}

export async function signIn(browser: Browser, baseURL: string, email: string, secret: string) {
  const client = await device(browser, baseURL);
  const response = await client.post("/api/auth/sign-in/email", { email, password: secret });
  return { ...client, status: response.status() };
}

export async function developmentDatabase() {
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const { rows: [target] } = await db.query(
    "select current_database()='neondb' and current_setting('neon.branch_id', true)='br-holy-shape-b6jokil2' as allowed");
  expect(target.allowed).toBe(true);
  return db;
}

export async function cleanUp(db: Pool, users: { id: string; email: string }[], contexts: BrowserContext[]) {
  for (const user of users) {
    await db.query("delete from verifications where value=$1", [user.id]);
    await db.query("delete from users where id=$1 and email=$2", [user.id, user.email]);
  }
  await Promise.all(contexts.map(context => context.close()));
  await db.end();
}
