import { EventEmitter } from "node:events";
import { drizzle } from "drizzle-orm/neon-serverless";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationPool } from "./pool";

type Done = (error?: Error, result?: unknown) => void;
type Reply = "ok" | "hang" | Error;

/** Stands in for the driver's connection. `reply` decides each statement; `drop` closes the connection. */
let connections: FakeClient[] = [];
let refuse: Error | undefined;
let reply: (statement: string, client: FakeClient) => Reply = () => "ok";

class FakeClient extends EventEmitter {
  _queryable = true;
  _ending = false;
  received: string[] = [];
  private pending = new Set<Done>();

  connect(done: Done) {
    connections.push(this);
    setImmediate(() => done(refuse));
  }

  query(statement: string | { text: string }, values?: unknown, callback?: Done) {
    const text = typeof statement === "string" ? statement : statement.text;
    if (callback) return this.run(text, callback);
    return new Promise((resolve, reject) => this.run(text, (error, result) => error ? reject(error) : resolve(result)));
  }

  private run(text: string, done: Done) {
    if (!this._queryable) return setImmediate(done, new Error("not queryable"));
    this.received.push(text);
    const answer = reply(text, this);
    if (answer === "hang" || !this._queryable) { this.pending.add(done); return this._queryable || this.fail(); }
    setImmediate(() => answer === "ok" ? done(undefined, { rows: [], rowCount: 1 }) : done(answer));
  }

  private fail() {
    for (const done of this.pending) done(new Error("Connection terminated unexpectedly"));
    this.pending.clear();
  }

  /** As in the driver: unusable, statements rejected, then an "error" event outside the caller's stack. */
  drop() {
    this._queryable = false;
    this.fail();
    setImmediate(() => this.emit("error", new Error("Connection terminated unexpectedly")));
  }

  end() { this._ending = true; }
}

const settled = () => new Promise(resolve => setImmediate(resolve));
const sent = () => connections.flatMap(client => client.received);
const writes = () => sent().filter(statement => statement.startsWith("insert"));

describe("application pool", () => {
  let pool: ApplicationPool;

  beforeEach(() => {
    connections = [];
    refuse = undefined;
    reply = () => "ok";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    pool = new ApplicationPool({ max: 1 });
    (pool as unknown as { Client: typeof FakeClient }).Client = FakeClient;
  });
  afterEach(async () => {
    await pool.end();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it("replaces an idle connection that dropped", async () => {
    await pool.query("select 'a'");
    connections[0].drop();
    await settled();
    expect(console.warn).toHaveBeenCalledOnce();
    await pool.query("insert 'b'");
    expect(connections.map(client => client.received)).toEqual([["select 'a'"], ["insert 'b'"]]);
  });

  it("finds a connection that died in silence before sending the caller's statement", async () => {
    await pool.query("select 'a'");
    sleep(60_000);
    reply = (_, client) => { if (client === connections[0]) client.drop(); return "ok"; };
    await pool.query("insert 'b'");
    expect(connections.map(client => client.received)).toEqual([["select 'a'", "select 1"], ["insert 'b'"]]);
  });

  it("gives up on a connection that does not answer the check", async () => {
    await pool.query("select 'a'");
    sleep(60_000);
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    reply = statement => statement === "select 1" ? "hang" : "ok";
    const write = pool.query("insert 'b'");
    await vi.waitFor(() => expect(sent()).toContain("select 1"));
    await vi.advanceTimersByTimeAsync(5_000);
    await write;
    expect(connections).toHaveLength(2);
    expect(writes()).toEqual(["insert 'b'"]);
  });

  it("checks only connections that sat idle, and keeps the healthy ones", async () => {
    await pool.query("select 'a'");
    await pool.query("select 'b'");
    sleep(60_000);
    await pool.query("select 'c'");
    expect(connections).toHaveLength(1);
    expect(sent()).toEqual(["select 'a'", "select 'b'", "select 1", "select 'c'"]);
  });

  it("reports a lasting failure with its real cause, after a single attempt per request", async () => {
    await pool.query("select 'a'");
    connections[0].drop();
    await settled();
    refuse = new Error("the database is unavailable");
    await expect(pool.query("insert 'b'")).rejects.toThrow("the database is unavailable");
    await expect(pool.connect()).rejects.toThrow("the database is unavailable");
    expect(connections).toHaveLength(3);
    expect(writes()).toEqual([]);
    refuse = undefined;
    await pool.query("insert 'c'");
    expect(writes()).toEqual(["insert 'c'"]);
  });

  it("never repeats a write whose connection dropped before the answer", async () => {
    reply = (statement, client) => { if (statement === "insert 'a'") client.drop(); return "ok"; };
    await expect(pool.query("insert 'a'")).rejects.toThrow("Connection terminated");
    expect(writes()).toEqual(["insert 'a'"]);
    await pool.query("select 'b'");
    expect(connections).toHaveLength(2);
    expect(writes()).toEqual(["insert 'a'"]);
  });

  it("passes on database errors unchanged, without repeating the statement", async () => {
    const duplicate = Object.assign(new Error("duplicate key"), { code: "23505" });
    reply = statement => statement.startsWith("insert") ? duplicate : "ok";
    await expect(pool.query("insert 'a'")).rejects.toBe(duplicate);
    expect(writes()).toEqual(["insert 'a'"]);
    await pool.query("select 'b'");
    expect(writes()).toEqual(["insert 'a'"]);
  });

  it.each(["between statements", "during the commit"])("fails a transaction once when it drops %s", async moment => {
    const uncaught = vi.fn();
    process.on("uncaughtException", uncaught);
    try {
      if (moment === "during the commit") reply = (statement, client) => { if (statement === "commit") client.drop(); return "ok"; };
      const work = vi.fn(async (tx: { execute(query: ReturnType<typeof sql>): Promise<unknown> }) => {
        await tx.execute(sql`insert 'a'`);
        if (moment === "between statements") connections[0].drop();
        await settled();
        await tx.execute(sql`insert 'b'`);
      });
      await expect(drizzle({ client: pool }).transaction(work)).rejects.toThrow();
      expect(work).toHaveBeenCalledOnce();
      expect(connections).toHaveLength(1);
      expect(writes()).toEqual(moment === "during the commit" ? ["insert 'a'", "insert 'b'"] : ["insert 'a'"]);
      await pool.query("select 'c'");
      expect(connections[1].received).toEqual(["select 'c'"]);
      expect(uncaught).not.toHaveBeenCalled();
    } finally {
      process.off("uncaughtException", uncaught);
    }
  });
});
