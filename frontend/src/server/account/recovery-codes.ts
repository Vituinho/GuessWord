import "server-only";
import { count, eq, min } from "drizzle-orm";
import { db } from "@/server/db";
import { recoveryCodes } from "@/server/db/schema";

export async function getRecoveryCodes(userId: string) {
  const [row] = await db.select({ remaining: count(), createdAt: min(recoveryCodes.createdAt) })
    .from(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  return row;
}
