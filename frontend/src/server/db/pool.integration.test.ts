import { randomUUID } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEVELOPMENT_BRANCH } from "./production-target";

// Real drops on the development branch: GUESSWORD_NEON_INTEGRATION=1 npx vitest run <this file>.
// The test ends only the server process of its own connection. Its rows use random keys and are removed.
const enabled = process.env.GUESSWORD_NEON_INTEGRATION === "1";

describe.skipIf(!enabled)("lost connections on PostgreSQL", { timeout: 30_000 }, () => {
  const keys: string[] = [];
  let admin: Pool;
  let authorised = false;
  let app: typeof import("./client");

  const newKey = () => { const key = `gw-pool-${randomUUID()}`; keys.push(key); return key; };
  const insert = (key: string) => sql`insert into verifications (id, identifier, value, expires_at) values (${randomUUID()}, ${key}, 'pool-test', now())`;
  const count = async (key: string) => (await admin.query("select count(*)::int as n from verifications where identifier=$1", [key])).rows[0].n;
  const pid = async () => (await app.pool.query("select pg_backend_pid() as pid")).rows[0].pid as number;
  const kill = async (id: number) => {
    expect((await admin.query("select pg_terminate_backend($1) as ended", [id])).rows[0].ended).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 1_000));
  };

  beforeAll(async () => {
    // With NODE_ENV "test", Next.js would not read .env.local.
    vi.stubEnv("NODE_ENV", "development");
    const { loadEnvConfig } = await import("@next/env");
    loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
    // The direct connection: behind the pooler, the server process is not tied to the client.
    vi.stubEnv("DATABASE_URL", process.env.DATABASE_URL_UNPOOLED);
    admin = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    const { rows: [target] } = await admin.query("select current_setting('neon.branch_id', true) as branch");
    if (target.branch !== DEVELOPMENT_BRANCH) throw new Error("Unexpected database");
    authorised = true;
    app = await import("./client");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    if (authorised) {
      await admin.query("delete from verifications where identifier = any($1)", [keys]);
      expect((await admin.query("select 1 from verifications where identifier = any($1)", [keys])).rowCount).toBe(0);
    }
    await app?.pool.end();
    await admin?.end();
  });

  it("recovers from an idle connection ended by the server and writes once", async () => {
    const key = newKey();
    const before = await pid();
    await kill(before);
    await app.db.execute(insert(key));
    expect(await pid()).not.toBe(before);
    expect(await count(key)).toBe(1);
  });

  it("undoes a transaction that lost its connection, without running it again", async () => {
    const key = newKey();
    const work = vi.fn(async (tx: Parameters<Parameters<typeof app.withDbTransaction>[0]>[0]) => {
      await tx.execute(insert(key));
      await kill(Number((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0].pid));
      await tx.execute(insert(key));
    });
    await expect(app.withDbTransaction(work)).rejects.toThrow();
    expect(work).toHaveBeenCalledOnce();
    expect(await count(key)).toBe(0);
    await app.withDbTransaction(tx => tx.execute(insert(key)));
    expect(await count(key)).toBe(1);
  });
});
