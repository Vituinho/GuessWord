"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button, Field, Notice } from "@/components/ui/primitives";

type Mode = "request" | "reset" | "verify" | "confirm";
const labels = { request: "Solicitar link", reset: "Salvar nova senha", verify: "Enviar confirmação", confirm: "Confirmar e-mail" };

export function MailForm({ mode, email, ready = true }: { mode: Mode; email?: string; ready?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const finish = mode === "reset" || mode === "confirm";
  if (!ready) return <Notice tone="error">Envio de e-mails indisponível. Tente novamente mais tarde.</Notice>;
  if (finish && success) return <Notice tone="success">{success}</Notice>;
  return <form className="gw-form" aria-busy={pending} onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const token = window.location.hash.slice(1);
    const newPassword = String(data.get("newPassword"));
    setError(""); setSuccess("");
    if (mode === "reset" && newPassword !== data.get("repeat")) return setError("As senhas precisam ser iguais.");
    if (finish && !token) return setError("Link incompleto. Solicite outro link.");
    setPending(true);
    try {
      const result = mode === "verify" ? await authClient.sendVerificationEmail({ email: email! })
        : mode === "request" ? await authClient.requestPasswordReset({ email: String(data.get("email")).trim() })
        : mode === "confirm" ? await authClient.verifyEmail({ query: { token } })
        : await authClient.resetPassword({ token, newPassword });
      if (result.error) {
        setError(result.error.status === 429 ? "Aguarde um minuto antes de tentar novamente."
          : finish ? "Link inválido ou expirado. Solicite um novo link." : "Não foi possível processar o pedido. Tente mais tarde.");
        return;
      }
      if (finish) window.history.replaceState(null, "", location.pathname);
      setSuccess(mode === "confirm" ? "E-mail confirmado." : mode === "reset" ? "Senha alterada. Entre novamente."
        : mode === "verify" ? "Pedido aceito. Confira sua caixa de entrada e o spam."
        : "Se a conta existir, confira seu e-mail. O link vale por 30 minutos.");
    } catch { setError("Falha na conexão. Tente novamente."); }
    finally { setPending(false); }
  }}>
    {mode === "request" && <Field id="email" name="email" label="E-mail" type="email" required autoComplete="email" />}
    {mode === "reset" && <>
      <Field id="newPassword" name="newPassword" label="Nova senha (8 a 120 caracteres)" type="password" autoComplete="new-password" minLength={8} maxLength={120} required />
      <Field id="repeat" name="repeat" label="Confirme a nova senha" type="password" required autoComplete="new-password" />
    </>}
    {mode === "verify" && <p>E-mail ainda não confirmado.</p>}
    {error && <Notice tone="error">{error}</Notice>}
    {success && <Notice tone="success">{success}</Notice>}
    <Button disabled={pending}>{pending ? "Aguarde…" : success ? "Reenviar link" : labels[mode]}</Button>
    {error && mode === "reset" && <Link className="gw-text-link" href="/recuperar">Solicitar outro link</Link>}
  </form>;
}
