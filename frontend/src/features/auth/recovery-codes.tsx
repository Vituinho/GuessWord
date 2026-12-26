"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, Notice } from "@/components/ui/primitives";
import { newPasswordProblem, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/account/password";
import { FEW_RECOVERY_CODES, RECOVERY_CODES } from "@/domain/account/recovery-codes";
import { authClient } from "@/lib/auth-client";
import { explain, offline, Username, type Failure } from "./account-security";

/** Asks for codes while the account has none, or almost none. */
export function RecoveryNotice({ remaining }: { remaining: number }) {
  if (remaining > FEW_RECOVERY_CODES) return null;
  return <section className="gw-panel gw-legacy" aria-labelledby="recovery-title">
    <h2 id="recovery-title">{remaining ? "Seus códigos de recuperação estão acabando" : "Proteja o acesso à sua conta"}</h2>
    <p>{remaining ? `${remaining === 1 ? "Resta 1 código" : `Restam ${remaining} códigos`}. Gere novos para não perder o acesso se esquecer a senha.`
      : "Se você esquecer a senha, um código de recuperação permite criar outra. Gere os seus e guarde-os."}</p>
    <div className="gw-account-actions"><Link className="gw-button gw-primary" href="/configuracoes#codigos">Gerar códigos</Link></div>
  </section>;
}

function CodeList({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState<"yes" | "failed">();
  const save = () => {
    const text = `GuessWord - códigos de recuperação\r\nCada código funciona uma única vez. Guarde em um lugar seguro.\r\n\r\n${codes.join("\r\n")}\r\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: "guessword-codigos-de-recuperacao.txt" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };
  return <div className="gw-form">
    <Notice tone="success">Códigos criados. Eles aparecem só agora: guarde-os antes de sair desta página.</Notice>
    <ol className="gw-codes" aria-label="Códigos de recuperação">{codes.map(code => <li key={code}><code>{code}</code></li>)}</ol>
    <div className="gw-account-actions">
      <Button type="button" variant="secondary" onClick={save}>Baixar códigos</Button>
      <Button type="button" variant="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(codes.join("\n")); setCopied("yes"); } catch { setCopied("failed"); }
      }}>Copiar códigos</Button>
      <Button type="button" onClick={onDone}>Já guardei</Button>
    </div>
    {copied === "yes" && <Notice tone="success">Códigos copiados.</Notice>}
    {copied === "failed" && <Notice tone="error">Não foi possível copiar. Baixe ou anote os códigos.</Notice>}
  </div>;
}

export function RecoveryCodes({ email, remaining, created }: { email: string; remaining: number; created: string | null }) {
  const router = useRouter();
  const [codes, setCodes] = useState<string[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const password = String(new FormData(event.currentTarget).get("password"));
    setError("");
    setPending(true);
    try {
      const result = await authClient.$fetch<{ codes: string[] }>("/recovery-codes/generate", { method: "POST", body: { password } });
      if (result.error) return setError(explain(result.error, "Não foi possível criar os códigos. Tente novamente."));
      setCodes(result.data.codes);
    } catch { setError(offline); }
    finally { setPending(false); }
  }

  if (codes) return <CodeList codes={codes} onDone={() => { setCodes(undefined); router.refresh(); }} />;
  return <>
    <p role="status">{remaining ? `${remaining} de ${RECOVERY_CODES} códigos disponíveis${created ? `, criados em ${created}` : ""}.` : "Você ainda não tem códigos disponíveis."}</p>
    <form className="gw-form" aria-busy={pending} onSubmit={submit}>
      <Username email={email} />
      <Field id="recoveryPassword" name="password" label="Confirme sua senha para gerar códigos" type="password" autoComplete="current-password"
        required maxLength={PASSWORD_MAX_LENGTH} onChange={() => setError("")} />
      {remaining > 0 && <p className="gw-field-help">Os códigos atuais deixam de funcionar quando você gera novos.</p>}
      {error && <Notice tone="error">{error}</Notice>}
      <Button disabled={pending}>{pending ? "Gerando…" : remaining ? "Gerar novos códigos" : "Gerar códigos"}</Button>
    </form>
  </>;
}

export function RecoverAccount() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get("newPassword"));
    const problem = newPasswordProblem(newPassword, "")
      ?? (newPassword === data.get("repeat") ? null : "A confirmação não é igual à nova senha.");
    if (problem) return setError(problem);
    setError("");
    setPending(true);
    try {
      const result = await authClient.$fetch("/recovery-codes/recover", {
        method: "POST", body: { email: String(data.get("email")).trim(), code: String(data.get("code")).trim(), newPassword },
      });
      if (!result.error) return setDone(true);
      const { status = 500, code, message }: Failure = result.error;
      setError(status === 429 ? "Muitas tentativas. Aguarde um minuto e tente novamente."
        : code === "WEAK_PASSWORD" && message ? message
          : status < 500 ? "E-mail ou código inválido. Confira os dois ou use outro código."
            : "Não foi possível alterar a senha. Tente novamente.");
    } catch { setError(offline); }
    finally { setPending(false); }
  }

  if (done) return <Notice tone="success">Senha alterada e todos os dispositivos desconectados. Este código não funciona mais. Entre com a nova senha.</Notice>;
  return <form className="gw-form" aria-busy={pending} onSubmit={submit} onInput={() => setError("")}>
    <Field id="recoverEmail" name="email" label="E-mail da conta" type="email" autoComplete="username" required />
    <Field id="recoverCode" name="code" label="Código de recuperação" autoComplete="off" autoCapitalize="characters" spellCheck={false}
      placeholder="XXXX-XXXX-XXXX-XXXX" required maxLength={64} />
    <Field id="recoverPassword" name="newPassword" label="Nova senha" type="password" autoComplete="new-password"
      required minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} aria-describedby="recover-rules" />
    <p className="gw-field-help" id="recover-rules">De {PASSWORD_MIN_LENGTH} a {PASSWORD_MAX_LENGTH} caracteres, com pelo menos uma letra e um número.</p>
    <Field id="recoverRepeat" name="repeat" label="Confirme a senha" type="password" autoComplete="new-password" required maxLength={PASSWORD_MAX_LENGTH} />
    {error && <Notice tone="error">{error}</Notice>}
    <Button disabled={pending}>{pending ? "Alterando…" : "Alterar senha"}</Button>
  </form>;
}
