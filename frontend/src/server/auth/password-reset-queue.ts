import { createHmac } from "node:crypto";
import type { AuthContext, BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { after } from "next/server";
import { z } from "zod";
import { deliver, mailReady, MailRejected } from "@/server/mail";

export const RESET_REQUEST = "passwordResetRequest";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Longer than one delivery can take. A worker that dies gives the request back after this. */
const LEASE = 2 * MINUTE;
/**
 * Minimum waits. New requests and the 15-minute schedule pick up what is due. The longer waits end
 * a little before a multiple of 15, so that a request does not just miss a run.
 */
const RETRY_AFTER = [1, 5, 25, 115].map(minutes => minutes * MINUTE);
const MAX_ATTEMPTS = RETRY_AFTER.length + 1;
const BATCH = 5;
/** A link is only repeated while it leaves the person this long to use it. */
const USABLE = 10 * MINUTE;

type ResetRequest = { id: string; email: string; status: "pending" | "failed"; attempts: number; nextAttemptAt: Date; createdAt: Date };
type Context = Pick<AuthContext, "internalAdapter" | "logger" | "options" | "secret"> & {
  adapter: Pick<AuthContext["adapter"], "findMany" | "incrementOne" | "updateMany" | "delete" | "deleteMany">;
};

const answer = { status: true, message: "If this email exists in our system, check your email for the reset link" };
const input = z.object({ email: z.email().max(320) });

/**
 * Password recovery whose response does the same work for every address: it stores the request and
 * answers. Looking the account up, creating the token and calling the provider happen afterwards,
 * from the stored row, so neither the content nor the time of the response depends on the account.
 */
export const passwordResetQueue = {
  id: "password-reset-queue",
  schema: {
    [RESET_REQUEST]: {
      fields: {
        email: { type: "string", required: true },
        status: { type: "string", required: true },
        attempts: { type: "number", required: true },
        nextAttemptAt: { type: "date", required: true },
        createdAt: { type: "date", required: true },
      },
    },
  },
  hooks: {
    before: [{
      matcher: context => context.path === "/request-password-reset",
      handler: createAuthMiddleware(async context => {
        // Without a provider, Better Auth refuses every address alike.
        if (!mailReady) return;
        const body = input.safeParse(context.body);
        if (!body.success) throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Invalid email" });
        const now = new Date();
        await context.context.adapter.create({
          model: RESET_REQUEST,
          data: { email: body.data.email.toLowerCase(), status: "pending", attempts: 0, nextAttemptAt: now, createdAt: now },
        });
        // Only a head start. `after` is best effort: if it never runs, the row is still there.
        after(async () => {
          try {
            await deliverPasswordResets(context.context);
          } catch {
            context.context.logger.error("Password recovery requests could not be processed; they remain stored.");
          }
        });
        return answer;
      }),
    }],
  },
} satisfies BetterAuthPlugin;

/**
 * The token of one attempt. Only the server secret can produce it from the stored row, so a retry
 * can repeat a message exactly although the queue holds no token.
 */
const tokenFor = (secret: string, id: string, attempt: number) =>
  createHmac("sha256", secret).update(`password-reset:${id}:${attempt}`).digest("base64url");
const identifierOf = (token: string) => `reset-password:${token}`;

/**
 * The link to send. If an earlier attempt may have reached the provider, its link is repeated with
 * the same key, never extended. A link already used or about to expire is replaced by a new one.
 */
async function linkFor({ adapter, internalAdapter, options, secret }: Context, id: string, attempt: number, userId: string) {
  const earlier = Array.from({ length: attempt - 1 }, (_, index) => ({ attempt: index + 1, token: tokenFor(secret, id, index + 1) }));
  if (earlier.length) {
    const [open] = await adapter.findMany<{ identifier: string; expiresAt: Date }>({
      model: "verification", limit: 1, sortBy: { field: "expiresAt", direction: "desc" },
      where: [
        { field: "identifier", operator: "in", value: earlier.map(({ token }) => identifierOf(token)) },
        { field: "value", value: userId },
        { field: "expiresAt", operator: "gt", value: new Date(Date.now() + USABLE) },
      ],
    });
    const match = open && earlier.find(({ token }) => identifierOf(token) === open.identifier);
    if (match) return { ...match, expiresAt: new Date(open.expiresAt) };
  }
  const token = tokenFor(secret, id, attempt);
  const expiresAt = new Date(Date.now() + options.emailAndPassword!.resetPasswordTokenExpiresIn! * 1000);
  await internalAdapter.createVerificationValue({ identifier: identifierOf(token), value: userId, expiresAt });
  return { attempt, token, expiresAt };
}

/**
 * Processes one batch of due requests. Safe to run concurrently and to repeat: each request is
 * claimed atomically, and is deleted only after the provider accepts the message. After a crash
 * between those two steps, the provider recognises the repeated message while its link is usable.
 * Later than that, a second message goes out rather than none.
 */
export async function deliverPasswordResets(context: Context) {
  const { adapter, internalAdapter, logger } = context;
  const result = { claimed: 0, retrying: 0, failed: 0 };
  if (!mailReady) return result;
  // Newest first, so that a backlog does not hold back who is waiting now.
  const due = await adapter.findMany<ResetRequest>({
    model: RESET_REQUEST, limit: BATCH, sortBy: { field: "nextAttemptAt", direction: "desc" },
    where: [{ field: "status", value: "pending" }, { field: "nextAttemptAt", operator: "lte", value: new Date() }],
  });
  for (const { id, email, attempts } of due) {
    const claimed = await adapter.incrementOne({
      model: RESET_REQUEST, increment: { attempts: 1 }, set: { nextAttemptAt: new Date(Date.now() + LEASE) },
      where: [{ field: "id", value: id }, { field: "status", value: "pending" }, { field: "attempts", value: attempts }],
    });
    if (!claimed) continue;
    result.claimed++;
    const attempt = attempts + 1;
    let link: Awaited<ReturnType<typeof linkFor>> | undefined;
    try {
      const found = await internalAdapter.findUserByEmail(email);
      if (found) {
        link = await linkFor(context, id, attempt, found.user.id);
        await deliver(found.user.email, link.token, {
          expiresAt: link.expiresAt, idempotencyKey: `password-reset/${id}/${link.attempt}`,
        });
      }
      await adapter.delete({ model: RESET_REQUEST, where: [{ field: "id", value: id }] });
    } catch (error) {
      const final = attempt >= MAX_ATTEMPTS;
      result[final ? "failed" : "retrying"]++;
      // The attempt number is the claim: a newer worker's state is never overwritten.
      const owned = await adapter.updateMany({
        model: RESET_REQUEST, where: [{ field: "id", value: id }, { field: "attempts", value: attempt }],
        update: final ? { status: "failed" } : { nextAttemptAt: new Date(Date.now() + RETRY_AFTER[attempt - 1]) },
      });
      // Certainly not sent: the next attempt gets a new link, with its full validity.
      if (owned && link && error instanceof MailRejected) await internalAdapter.deleteVerificationByIdentifier(identifierOf(link.token));
      // The cause and the address stay out of the logs.
      logger.error(`Password recovery ${id}: attempt ${attempt} of ${MAX_ATTEMPTS} failed${final ? "; giving up" : ""}.`);
    }
  }
  return result;
}

/** Failed requests are kept for a week, for whoever investigates, and then removed. */
export async function purgeFailedPasswordResets({ adapter }: Pick<Context, "adapter">) {
  return adapter.deleteMany({
    model: RESET_REQUEST,
    where: [{ field: "status", value: "failed" }, { field: "createdAt", operator: "lt", value: new Date(Date.now() - 7 * DAY) }],
  });
}
