import "server-only";
import { APIError } from "better-auth/api";

const key = process.env.RESEND_API_KEY;
const from = process.env.AUTH_EMAIL_FROM;
export const mailReady = Boolean(key && from);

export async function deliver(to: string, token: string, reset: boolean) {
  if (!key || !from) throw new Error("Mail unavailable");
  const link = new URL(reset ? "/redefinir" : "/confirmar-email", process.env.BETTER_AUTH_URL);
  link.hash = encodeURIComponent(token);
  const subject = reset ? "Redefina sua senha" : "Confirme seu e-mail";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: "GuessWord · " + subject,
      text: subject + " pelo link abaixo em até " + (reset ? "30 minutos" : "uma hora") +
        ".\n\n" + link.href + "\n\nSe você não solicitou esta mensagem, ignore este e-mail." }),
  });
  if (!response.ok || !(await response.json()).id) throw new Error("Mail provider did not accept message");
}

/** Only the signed-in owner of the address gets here, so a failure may be shown, without its cause. */
export async function sendConfirmation(to: string, token: string) {
  try {
    await deliver(to, token, false);
  } catch {
    console.error("Confirmation e-mail was not accepted by the provider.");
    throw new APIError("SERVICE_UNAVAILABLE", { code: "MAIL_UNAVAILABLE", message: "O envio de e-mails está indisponível no momento." });
  }
}
