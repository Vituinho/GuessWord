import "server-only";
import { APIError } from "better-auth/api";

const key = process.env.RESEND_API_KEY;
const from = process.env.AUTH_EMAIL_FROM;
export const mailReady = Boolean(key && from);

/** The provider answered that it will not send this message, so sending another is not a repeat. */
export class MailRejected extends Error {}

const clock = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" });

/**
 * With `reset`, the message depends only on the arguments and the configuration: the provider
 * accepts a repeated idempotency key only with an identical body, and then sends nothing new.
 */
export async function deliver(to: string, token: string, reset?: { expiresAt: Date; idempotencyKey: string }) {
  if (!key || !from) throw new Error("Mail unavailable");
  const link = new URL(reset ? "/redefinir" : "/confirmar-email", process.env.BETTER_AUTH_URL);
  link.hash = encodeURIComponent(token);
  const subject = reset ? "Redefina sua senha" : "Confirme seu e-mail";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
      ...(reset && { "Idempotency-Key": reset.idempotencyKey }) },
    body: JSON.stringify({ from, to: [to], subject: "GuessWord · " + subject,
      text: subject + " pelo link abaixo " + (reset ? `até ${clock.format(reset.expiresAt)} (horário de Brasília)` : "em até uma hora") +
        ".\n\n" + link.href + "\n\nSe você não solicitou esta mensagem, ignore este e-mail." }),
  });
  // 409 means that the key was already used, and 408 leaves the outcome open like a 5xx.
  if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) {
    throw new MailRejected("Mail provider rejected the message");
  }
  if (!response.ok || !(await response.json()).id) throw new Error("Mail provider did not accept message");
}

/** Only the signed-in owner of the address gets here, so a failure may be shown, without its cause. */
export async function sendConfirmation(to: string, token: string) {
  try {
    await deliver(to, token);
  } catch {
    console.error("Confirmation e-mail was not accepted by the provider.");
    throw new APIError("SERVICE_UNAVAILABLE", { code: "MAIL_UNAVAILABLE", message: "O envio de e-mails está indisponível no momento." });
  }
}
