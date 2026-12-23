import { deliver, mailReady } from "./mail";
import { z } from "zod";
import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { authSchema } from "@/server/db/schema";
import { db } from "@/server/db";
import { trustedOrigins } from "./auth/origins";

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
    minPasswordLength: 8,
    maxPasswordLength: 120,
    resetPasswordTokenExpiresIn: 1800,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: mailReady ? ({ user, token }) => deliver(user.email, token, true) : undefined,
  },
  emailVerification: {
    expiresIn: 3600,
    sendOnSignUp: false,
    sendVerificationEmail: mailReady ? ({ user, token }) => deliver(user.email, token, false) : undefined,
  },
  user: {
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
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
});
