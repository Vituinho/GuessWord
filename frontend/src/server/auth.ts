import { deliver, mailReady } from "./mail";
import { z } from "zod";
import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { eq } from "drizzle-orm";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/account/password";
import { authSchema, verifications } from "@/server/db/schema";
import { db } from "@/server/db";
import { trustedOrigins } from "./auth/origins";
import { accountGuard } from "./auth/account-guard";

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be configured before Better Auth starts.`);
  }

  return value;
}

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

export const auth = betterAuth({
  appName: "GuessWord",
  baseURL: requiredEnvironmentVariable("BETTER_AUTH_URL"),
  secret: requiredEnvironmentVariable("BETTER_AUTH_SECRET"),
  trustedOrigins: trustedOrigins(),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: authSchema,
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
    resetPasswordTokenExpiresIn: 1800,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: mailReady ? ({ user, token }) => deliver(user.email, token, true) : undefined,
  },
  emailVerification: {
    expiresIn: 3600,
    sendOnSignUp: false,
    sendVerificationEmail: mailReady ? ({ user, token }) => deliver(user.email, token, false) : undefined,
  },
  hooks: { before: accountGuard },
  user: {
    deleteUser: {
      enabled: true,
      // Sessions, accounts and study data follow the user row through foreign keys, in one
      // transaction. Verification rows only carry the user id as a value, so they go first.
      beforeDelete: async user => {
        await db.delete(verifications).where(eq(verifications.value, user.id));
      },
    },
    additionalFields: {
      dailyGoal: {
        type: "number", required: false, defaultValue: 0,
        validator: { input: z.number().int().min(0).max(20).multipleOf(5) },
      },
      nationality: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  socialProviders: googleClientId && googleClientSecret
    ? {
        google: {
          clientId: googleClientId,
          clientSecret: googleClientSecret,
        },
      }
    : {},
  rateLimit: {
    storage: "database",
    modelName: "rateLimit",
    customRules: {
      "/change-password": { window: 60, max: 5 },
      "/delete-user": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
});
