"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Notice, SelectField } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";


export function EditName({ name }: { name: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  return <form className="gw-form" onSubmit={async event => {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("name")).trim();
    if (!value || value.length > 80) return setStatus("error");
    setStatus("saving");
    try {
      const result = await authClient.updateUser({ name: value });
      if (result.error) return setStatus("error");
      setStatus("saved");
      router.refresh();
    } catch { setStatus("error"); }
  }}>
    <Field name="name" id="profile-name" label="Nome de exibição" defaultValue={name} required
      maxLength={80} autoComplete="name" disabled={status === "saving"} onChange={() => setStatus("idle")} />
    <Button disabled={status === "saving"}>{status === "saving" ? "Salvando…" : "Salvar nome"}</Button>
    {status === "saved" && <Notice tone="success">Nome atualizado.</Notice>}
    {status === "error" && <Notice tone="error">Não foi possível salvar. Confira o nome e tente novamente.</Notice>}
  </form>;
}

export function GoalPreference({ initial }: { initial: number }) {
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const [value, setValue] = useState(initial);
  const [state, setState] = useState("idle");
  return <><SelectField label="Exercícios por dia" value={refreshing ? value : initial} disabled={refreshing || state === "saving"} onChange={async event => {
    const dailyGoal = Number(event.target.value);
    setState("saving");
    try {
      const result = await authClient.$fetch("/update-user", { method: "POST", body: { dailyGoal } });
      if (result.error) throw new Error();
      setValue(dailyGoal);
      setState("saved");
      refresh(() => router.refresh());
    } catch { setState("error"); }
  }}>
    <option value="0">Sem meta</option>
    {[5, 10, 15, 20].map(goal => <option key={goal} value={goal}>{goal} exercícios</option>)}
  </SelectField>
  {state === "error" ? <Notice tone="error">Não foi possível salvar. Tente novamente.</Notice> :
    <p role="status">{state === "saving" || refreshing ? "Salvando…" : state === "saved" && initial === value ? "Meta salva na sua conta." : "Sua meta acompanha a conta em todos os dispositivos."}</p>}</>;
}
