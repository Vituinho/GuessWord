import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { DELETE_CONFIRMATION, NAME_MAX_LENGTH, newPasswordProblem } from "@/domain/account/password";

const refuse = (code: string, message: string) => new APIError("BAD_REQUEST", { code, message });

// Better Auth leaves two choices to the client that this product does not: keeping other sessions
// after a password change, and deleting a fresh session's account without the password. It also sends
// confirmations to anonymous callers, which would tell them whether an address has an account.
export const accountGuard = createAuthMiddleware(async context => {
  const body = (context.body ?? {}) as Record<string, unknown>;

  if (context.path === "/sign-up/email" || context.path === "/update-user") {
    // The form has the same limit. Better Auth accepts names of any size, and pictures are not used here.
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > NAME_MAX_LENGTH)) {
      throw refuse("INVALID_NAME", `O nome precisa ter de 1 a ${NAME_MAX_LENGTH} caracteres.`);
    }
    if (body.image) throw refuse("UNSUPPORTED_REQUEST", "Imagem de perfil não suportada.");
  }

  if (context.path === "/change-password") {
    const { currentPassword, newPassword } = body;
    if (typeof currentPassword === "string" && typeof newPassword === "string") {
      const problem = newPasswordProblem(newPassword, currentPassword);
      if (problem) throw refuse("WEAK_PASSWORD", problem);
    }
    return { context: { body: { revokeOtherSessions: true } } };
  }

  if (context.path === "/send-verification-email") {
    const session = await getSessionFromCtx(context);
    if (!session) throw new APIError("UNAUTHORIZED", { code: "UNAUTHORIZED", message: "Entre na sua conta para confirmar o e-mail." });
    const { email } = session.user;
    if (body.email !== undefined && (typeof body.email !== "string" || body.email.toLowerCase() !== email.toLowerCase())) {
      throw refuse("EMAIL_MISMATCH", "Só é possível confirmar o e-mail da sua conta.");
    }
    return { context: { body: { email } } };
  }

  if (context.path === "/delete-user") {
    if (typeof body.password !== "string" || !body.password || body.confirmation !== DELETE_CONFIRMATION) {
      throw refuse("CONFIRMATION_REQUIRED", `Informe sua senha e escreva ${DELETE_CONFIRMATION} para excluir a conta.`);
    }
    if (body.token !== undefined || body.callbackURL !== undefined) {
      throw refuse("UNSUPPORTED_REQUEST", "Pedido de exclusão não suportado.");
    }
  }
});
