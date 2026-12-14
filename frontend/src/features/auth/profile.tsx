"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Notice, SelectField } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";
import { goals, goalKey, useGoal } from "@/features/dashboard/practice-week";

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

export function GoalPreference({ userId }: { userId: string }) {
  const goal = useGoal(userId);
  const [error, setError] = useState(false);
  return <><SelectField label="Exercícios por dia" value={goal} onChange={event => {
    try {
      localStorage.setItem(goalKey(userId), event.target.value);
      window.dispatchEvent(new Event("storage"));
      setError(false);
    } catch { setError(true); }
  }}>
    <option value="0">Sem meta</option>
    {goals.map(value => <option key={value} value={value}>{value} exercícios</option>)}
  </SelectField>{error && <Notice tone="error">O navegador bloqueou o armazenamento da meta.</Notice>}</>;
}
