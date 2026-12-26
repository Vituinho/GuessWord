"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/layout/platform-icons";
import { Button, Notice } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

function AccountField({ id, label, type, ...props }: React.ComponentProps<"input"> & { id: string; label: string }) {
  const [visible, setVisible] = useState(false);
  const secret = type === "password";
  return <div className="gw-field">
    <label htmlFor={id}>{label}</label>
    <div className="gw-account-input">
      <Icon name={secret ? "lock" : type === "email" ? "mail" : "person"} size={19} />
      <input className="gw-input" id={id} type={visible ? "text" : type} {...props} />
      {secret && <button type="button" aria-controls={id}
        aria-label={(visible ? "Ocultar " : "Mostrar ") + (id === "confirmation" ? "confirmação de senha" : "senha")}
        onClick={() => setVisible(!visible)}><Icon name={visible ? "hidden" : "eye"} /></button>}
    </div>
  </div>;
}

export function AccountForm({ create = false, notice }: { create?: boolean; notice?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email")).trim();
    const password = String(values.get("password"));
    const name = String(values.get("name") ?? "").trim();
    setError("");
    if (create && !name) { setError("Informe seu nome."); return; }
    if (create && password !== values.get("confirmation")) { setError("As senhas precisam ser iguais."); return; }
    setPending(true);
    try {
      const result = create ? await authClient.signUp.email({ name, email, password }) : await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.status === 429 ? "Muitas tentativas. Aguarde um minuto e tente novamente."
          : create ? "Não foi possível criar a conta. Confira o e-mail ou tente entrar."
            : "Não foi possível entrar. Confira seu e-mail e senha.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Não foi possível conectar. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <h1>{create ? "Crie sua conta" : "Bem-vindo de volta"}</h1>
    <p>{create ? "Comece a estudar vocabulário em inglês." : "Entre para continuar seus estudos."}</p>
    {notice && <Notice tone="success">{notice}</Notice>}
    <form onSubmit={submit} className="gw-form" aria-busy={pending}>
      {create && <AccountField id="name" name="name" label="Nome" autoComplete="name" required maxLength={80} />}
      <AccountField id="email" name="email" label="E-mail" type="email" placeholder="voce@exemplo.com" autoComplete="email" required />
      <AccountField id="password" name="password" placeholder={create ? "Crie uma senha" : "Digite sua senha"} label="Senha" type="password" autoComplete={create ? "new-password" : "current-password"} required minLength={create ? 8 : undefined} maxLength={120} aria-describedby={create ? "password-rules" : undefined} />
      {create && <><p className="gw-field-help" id="password-rules">Use pelo menos 8 caracteres.</p><AccountField id="confirmation" name="confirmation" label="Confirme a senha" type="password" autoComplete="new-password" required maxLength={120} /></>}
      {create && <p className="gw-field-help">Ao criar a conta, você concorda com os <Link className="gw-text-link" href="/termos">termos de uso</Link> e declara ter lido a <Link className="gw-text-link" href="/privacidade">política de privacidade</Link>.</p>}
      {error && <Notice tone="error">{error}</Notice>}
      <Button disabled={pending}>{pending ? "Aguarde…" : create ? "Criar conta" : "Entrar"}{!pending && <Icon name="arrow" size={18} />}</Button>
    </form>
    {!create && <p className="gw-auth-switch"><Link href="/recuperar">Esqueci minha senha</Link></p>}
    <p className="gw-auth-switch">{create ? "Já tem conta?" : "Primeira vez aqui?"} <Link href={create ? "/login" : "/cadastro"}>{create ? "Entrar" : "Crie sua conta"}</Link></p>
  </>;
}

export function SignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  return <><Button variant="secondary" disabled={pending} onClick={async () => {
    setPending(true);
    setError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) { setError(true); return; }
      router.replace("/login"); router.refresh();
    } catch { setError(true); } finally { setPending(false); }
  }}>{pending ? "Saindo…" : "Sair da conta"}</Button>{error && <Notice tone="error">Não foi possível sair. Tente novamente.</Notice>}</>;
}
