import { Pool, type PoolClient, type PoolConfig } from "@neondatabase/serverless";

/** Vercel may freeze an instance between requests, and Neon closes connections meanwhile. */
const CHECK_AFTER_IDLE_MS = 5_000;
const CHECK_TIMEOUT_MS = 5_000;

type Callback = (error: Error | undefined, client: PoolClient | undefined, release: (error?: Error | boolean) => void) => void;

/**
 * Survives connections that drop, without ever repeating a statement. The driver removes a lost
 * connection by itself, and the next checkout opens another. A statement that was already sent
 * fails to its caller, since the server may have completed it.
 */
export class ApplicationPool extends Pool {
  private readonly lastUsed = new WeakMap<PoolClient, number>();

  constructor(config: PoolConfig) {
    super(config);
    // An "error" event without a listener ends the process. The pool only listens to idle
    // connections, so a drop inside a transaction needs its own listener. Nothing is hidden:
    // the statement in progress, and any later one on that connection, still reject.
    this.on("connect", (client: PoolClient) => { client.on("error", () => undefined); });
    this.on("error", () => { console.warn("An idle database connection was lost and will be replaced."); });
    this.on("release", (_error: unknown, client: PoolClient) => { this.lastUsed.set(client, Date.now()); });
  }

  // pool.query() also gets its connection here, through the callback form.
  override connect(): Promise<PoolClient>;
  override connect(callback: Callback): void;
  override connect(callback?: Callback): Promise<PoolClient> | void {
    const checkout = this.checkOut();
    if (!callback) return checkout;
    checkout.then(
      client => callback(undefined, client, error => client.release(error)),
      (error: Error) => callback(error, undefined, () => undefined),
    );
  }

  /** A connection that sat idle is tried before use, when nothing of the caller has been sent yet. */
  private async checkOut(): Promise<PoolClient> {
    for (;;) {
      const client = await super.connect();
      const lastUsed = this.lastUsed.get(client);
      // A new connection was never released, so this ends as soon as the idle ones run out.
      if (lastUsed === undefined || Date.now() - lastUsed < CHECK_AFTER_IDLE_MS || await answers(client)) return client;
      client.release(true);
    }
  }
}

async function answers(client: PoolClient): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>(resolve => { timer = setTimeout(resolve, CHECK_TIMEOUT_MS, false); });
  try {
    return await Promise.race([client.query("select 1").then(() => true, () => false), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
