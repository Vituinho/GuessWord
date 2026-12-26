import { createHash, timingSafeEqual } from "node:crypto";
import { auth } from "@/server/auth";
import { purgeExpiredAccess } from "@/server/auth/expired-access";
import { deliverPasswordResets, purgeFailedPasswordResets } from "@/server/auth/password-reset-queue";

export const runtime = "nodejs";
export const maxDuration = 60;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Retries stored recovery requests. Called by the schedule in vercel.json, or by an operator with the same secret. */
export async function GET(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  const context = await auth.$context;
  const total = { claimed: 0, retrying: 0, failed: 0 };
  // One batch takes up to 50 seconds if the provider hangs, so a new one starts only early on.
  const lastStart = Date.now() + 8_000;
  let batch;
  do {
    batch = await deliverPasswordResets(context);
    for (const key of ["claimed", "retrying", "failed"] as const) total[key] += batch[key];
  } while (batch.claimed && Date.now() < lastStart);
  return Response.json({
    ...total, purged: await purgeFailedPasswordResets(context), expired: await purgeExpiredAccess(context),
  }, { headers });
}
