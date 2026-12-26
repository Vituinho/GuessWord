import { createHash, randomBytes } from "node:crypto";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sensitiveSessionMiddleware } from "better-auth/api";
import { z } from "zod";
import { newPasswordProblem, PASSWORD_MAX_LENGTH } from "@/domain/account/password";
import {
  formatRecoveryCode, normalizeRecoveryCode, RECOVERY_ALPHABET, RECOVERY_CODE_LENGTH, RECOVERY_CODES,
} from "@/domain/account/recovery-codes";
import { RESET_REQUEST } from "./password-reset-queue";

const MODEL = "recoveryCode";

const newCode = () => Array.from(randomBytes(RECOVERY_CODE_LENGTH), byte => RECOVERY_ALPHABET[byte % 32]).join("");

/**
 * A fast hash is enough, because the codes are random and not chosen by people. The account is part
 * of it, so a code only works with its owner. It does not use the server secret on purpose:
 * replacing that secret must not take away the only way back into an account.
 */
const hashCode = (userId: string, code: string) =>
  createHash("sha256").update(`guessword-recovery:${userId}:${normalizeRecoveryCode(code)}`).digest("hex");

/** The same answer for an unknown address, a wrong code, a used code and a replaced code. */
const invalid = () => new APIError("BAD_REQUEST", {
  code: "INVALID_RECOVERY", message: "E-mail ou código de recuperação inválido.",
});

/** Password recovery without e-mail: the owner keeps single-use codes, and only their hashes are stored. */
export const recoveryCodes = {
  id: "recovery-codes",
  schema: {
    [MODEL]: {
      fields: {
        userId: { type: "string", required: true, references: { model: "user", field: "id", onDelete: "cascade" } },
        codeHash: { type: "string", required: true, unique: true, returned: false },
        createdAt: { type: "date", required: true },
      },
    },
  },
  endpoints: {
    /** Replaces every earlier code. The answer is the only place where the new ones ever appear. */
    generateRecoveryCodes: createAuthEndpoint("/recovery-codes/generate", {
      method: "POST", use: [sensitiveSessionMiddleware],
      body: z.object({ password: z.string().min(1).max(PASSWORD_MAX_LENGTH) }),
    }, async context => {
      const { adapter, internalAdapter, password } = context.context;
      const userId = context.context.session.user.id;
      const account = await internalAdapter.findCredentialAccount(userId);
      if (!account?.password) throw new APIError("BAD_REQUEST", { code: "CREDENTIAL_ACCOUNT_NOT_FOUND", message: "Esta conta não tem senha própria." });
      if (!await password.verify({ hash: account.password, password: context.body.password })) {
        throw new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Senha atual incorreta." });
      }
      const codes = Array.from({ length: RECOVERY_CODES }, newCode);
      const createdAt = new Date();
      await adapter.transaction(async tx => {
        // Holds the account row, so that simultaneous requests leave one set of codes and not two.
        await tx.update({ model: "user", where: [{ field: "id", value: userId }], update: { updatedAt: createdAt } });
        await tx.deleteMany({ model: MODEL, where: [{ field: "userId", value: userId }] });
        for (const code of codes) await tx.create({ model: MODEL, data: { userId, codeHash: hashCode(userId, code), createdAt } });
      });
      context.setHeader("Cache-Control", "no-store");
      return context.json({ codes: codes.map(formatRecoveryCode) });
    }),

    /** Spends one code to set a new password, and signs every device out. It does not sign in. */
    recoverWithCode: createAuthEndpoint("/recovery-codes/recover", {
      method: "POST",
      body: z.object({ email: z.email().max(320), code: z.string().min(1).max(64), newPassword: z.string().max(1000) }),
    }, async context => {
      const { adapter, internalAdapter, password } = context.context;
      const { email, code, newPassword } = context.body;
      // Checked first, so that this answer says nothing about the account.
      const problem = newPasswordProblem(newPassword, "");
      if (problem) throw new APIError("BAD_REQUEST", { code: "WEAK_PASSWORD", message: problem });

      // Refusals make the same two queries, whether or not the address has an account.
      const found = await internalAdapter.findUserByEmail(email);
      const userId = found?.user.id ?? "";
      const where = [{ field: "codeHash", value: hashCode(userId, code) }, { field: "userId", value: userId }];
      if (!await adapter.findOne({ model: MODEL, where }) || !found) throw invalid();

      const passwordHash = await password.hash(newPassword);
      await adapter.transaction(async tx => {
        // Taking the row is what spends the code: of two simultaneous requests, only one gets it.
        if (!await tx.consumeOne({ model: MODEL, where })) throw invalid();
        const changed = await tx.updateMany({
          model: "account", update: { password: passwordHash, updatedAt: new Date() },
          where: [{ field: "userId", value: userId }, { field: "providerId", value: "credential" }],
        });
        if (!changed) throw invalid();
        await tx.deleteMany({ model: "session", where: [{ field: "userId", value: userId }] });
        // Links sent before the recovery would still change the password.
        await tx.deleteMany({ model: "verification", where: [{ field: "value", value: userId }] });
        await tx.deleteMany({ model: RESET_REQUEST, where: [{ field: "email", value: found.user.email.toLowerCase() }] });
      });
      context.setHeader("Cache-Control", "no-store");
      return context.json({ status: true });
    }),
  },
} satisfies BetterAuthPlugin;
