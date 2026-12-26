"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, Notice } from "@/components/ui/primitives";
import { DELETE_CONFIRMATION, newPasswordProblem, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/account/password";
import { authClient } from "@/lib/auth-client";

export type Failure = { status?: number; code?: string; message?: string };
export const offline = "Falha na conexão. Tente novamente.";

export function explain(error: Failure, fallback: string) {
  if (error.status === 429) return "Muitas tentativas. Aguarde um minuto e tente novamente.";
  if (error.status === 401) return "Sua sessão terminou. Entre novamente.";
  if (error.code === "INVALID_PASSWORD") return "Senha atual incorreta.";
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return "Esta conta não tem senha própria.";
  if (error.code === "WEAK_PASSWORD" && error.message) return error.message;
  return fallback;
}

/** Lets password managers attach the new password to the right account. */
export function Username({ email }: { email: string }) {
  return <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />;
}

export function ChangePassword({ email }: { email: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword"));
    const newPassword = String(data.get("newPassword"));
    setSuccess(false);
    const problem = newPasswordProblem(newPassword, currentPassword)
      ?? (newPassword === data.get("repeatPassword") ? null : "A confirmação não é igual à nova senha.");
    if (problem) return setError(problem);
    setError("");
    setPending(true);
    try {
      // The server always ends the other sessions and renews this one.
      const result = await authClient.changePassword({ currentPassword, newPassword });
      if (result.error) return setError(explain(result.error, "Não foi possível alterar a senha. Tente novamente."));
      form.reset();
      setSuccess(true);
    } catch { setError(offline); }
    finally { setPending(false); }
  }

  return <form className="gw-form" aria-busy={pending} onSubmit={submit} onInput={() => { setError(""); setSuccess(false); }}>
    <Username email={email} />
    <Field id="currentPassword" name="currentPassword" label="Senha atual" type="password" autoComplete="current-password"
      required maxLength={PASSWORD_MAX_LENGTH} />
    <Field id="newPassword" name="newPassword" label="Nova senha" type="password" autoComplete="new-password"
      required minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} aria-describedby="new-password-rules" />
    <p className="gw-field-help" id="new-password-rules">De {PASSWORD_MIN_LENGTH} a {PASSWORD_MAX_LENGTH} caracteres, com pelo menos uma letra e um número.</p>
    <Field id="repeatPassword" name="repeatPassword" label="Confirme a nova senha" type="password" autoComplete="new-password"
      required maxLength={PASSWORD_MAX_LENGTH} />
    {error && <Notice tone="error">{error}</Notice>}
    {success && <Notice tone="success">Senha alterada. Os outros dispositivos foram desconectados. Se alguém teve acesso à sua conta, gere também novos códigos de recuperação.</Notice>}
    <Button disabled={pending}>{pending ? "Alterando…" : "Alterar senha"}</Button>
  </form>;
}

export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !password || confirmation !== DELETE_CONFIRMATION) return;
    setError("");
    setPending(true);
    try {
      const result = await authClient.$fetch("/delete-user", { method: "POST", body: { password, confirmation } });
      if (result.error) {
        setError(explain(result.error, "Não foi possível excluir a conta. Nada foi removido."));
        setPending(false);
        return;
      }
      // A full navigation discards everything cached for the deleted account.
      window.location.replace("/login?conta=excluida");
    } catch {
      setError("Falha na conexão. Entre novamente para conferir se a conta foi excluída.");
      setPending(false);
    }
  }

  if (!open) return <Button type="button" variant="secondary" className="gw-danger-outline" onClick={() => setOpen(true)}>Excluir minha conta</Button>;

  return <form className="gw-form" aria-busy={pending} onSubmit={submit}>
    <Notice tone="error">Esta ação é permanente e não pode ser desfeita.</Notice>
    <Username email={email} />
    <Field id="deletePassword" label="Senha atual" type="password" autoComplete="current-password" required autoFocus
      maxLength={PASSWORD_MAX_LENGTH} value={password} onChange={event => { setPassword(event.target.value); setError(""); }} />
    <Field id="deleteConfirmation" label={`Digite ${DELETE_CONFIRMATION} para confirmar`} autoComplete="off" required
      autoCapitalize="characters" spellCheck={false} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
    {error && <Notice tone="error">{error}</Notice>}
    <div className="gw-account-actions">
      <Button variant="danger" disabled={pending || !password || confirmation !== DELETE_CONFIRMATION}>
        {pending ? "Excluindo…" : "Excluir definitivamente"}
      </Button>
      <Button type="button" variant="secondary" disabled={pending}
        onClick={() => { setOpen(false); setPassword(""); setConfirmation(""); setError(""); }}>Cancelar</Button>
    </div>
  </form>;
}
