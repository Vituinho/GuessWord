/** Same limit in the forms and on the server. */
export const NAME_MAX_LENGTH = 80;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 120;
/** Typed by the user to confirm an account deletion; the server requires it too. */
export const DELETE_CONFIRMATION = "EXCLUIR";

/** Returns why a new password is refused, or null. The same rule runs in the form and on the server. */
export function newPasswordProblem(newPassword: string, currentPassword: string): string | null {
  if (newPassword.length < PASSWORD_MIN_LENGTH || newPassword.length > PASSWORD_MAX_LENGTH) {
    return `A nova senha precisa ter de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_LENGTH} caracteres.`;
  }
  if (!/\p{L}/u.test(newPassword) || !/\p{N}/u.test(newPassword)) {
    return "A nova senha precisa ter pelo menos uma letra e um número.";
  }
  if (newPassword === currentPassword) return "A nova senha precisa ser diferente da atual.";
  return null;
}
