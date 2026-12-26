import { mailReady, sendConfirmation } from "./mail";
import { z } from "zod";
import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth, getCurrentAdapter } from "better-auth";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/account/password";
import { authSchema } from "@/server/db/schema";
import { db } from "@/server/db";
import { trustedOrigins } from "./auth/origins";
import { accountGuard } from "./auth/account-guard";
import { passwordResetQueue, RESET_REQUEST } from "./auth/password-reset-queue";
import { recoveryCodes } from "./auth/recovery-codes";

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
    // No sendResetPassword: it would run during the request, only for accounts that exist.
    // The passwordResetQueue plugin answers the request and delivers later.
  },
  emailVerification: {
    expiresIn: 3600,
    sendOnSignUp: false,
    sendVerificationEmail: mailReady ? ({ user, token }) => sendConfirmation(user.email, token) : undefined,
  },
  hooks: { before: accountGuard },
  plugins: [passwordResetQueue, recoveryCodes],
  databaseHooks: {
    user: {
      delete: {
        // Sessions, accounts and study data follow the user row. Verification rows only carry the
        // user id as a value, so they are removed here, inside the same deletion transaction.
        before: async (user, context) => {
          if (!context) throw new Error("Account deletion needs a request context.");
          const adapter = await getCurrentAdapter(context.context.adapter);
          await adapter.deleteMany({ model: "verification", where: [{ field: "value", value: user.id }] });
          await adapter.deleteMany({ model: RESET_REQUEST, where: [{ field: "email", value: user.email.toLowerCase() }] });
        },
      },
    },
  },
  user: {
    deleteUser: { enabled: true },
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
      "/recovery-codes/generate": { window: 60, max: 5 },
      "/recovery-codes/recover": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
});
