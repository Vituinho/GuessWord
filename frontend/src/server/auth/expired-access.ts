import type { AuthContext } from "better-auth";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Expired sessions and old request counters hold IP addresses and are of no more use. The longest
 * counting window is one minute, so a day is far beyond any limit still in effect.
 */
export async function purgeExpiredAccess({ adapter }: { adapter: Pick<AuthContext["adapter"], "deleteMany"> }, now = Date.now()) {
  const expired = { field: "expiresAt", operator: "lt" as const, value: new Date(now) };
  return await adapter.deleteMany({ model: "session", where: [expired] })
    + await adapter.deleteMany({ model: "verification", where: [expired] })
    + await adapter.deleteMany({ model: "rateLimit", where: [{ field: "lastRequest", operator: "lt", value: now - DAY }] });
}
