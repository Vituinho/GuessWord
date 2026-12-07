"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/overlays";
import { Button, Field, Notice } from "@/components/ui/primitives";

export function CreateList() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(""); setPending(true);
    try {
      const response = await fetch("/api/vocabulary/lists", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(values)) });
      if (!response.ok) throw new Error();
      form.reset();
      form.closest("dialog")?.close();
      router.refresh();
    } catch { setError("Não foi possível criar a lista."); } finally { setPending(false); }
  }
  return <Modal label="Criar lista" title="Nova lista">
    <form onSubmit={submit} className="gw-form" aria-busy={pending}>
      <Field id="list-name" name="name" label="Nome da lista" maxLength={80} required />
      <Field id="list-description" name="description" label="Descrição (opcional)" maxLength={500} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button disabled={pending}>{pending ? "Criando…" : "Salvar lista"}</Button>
    </form>
  </Modal>;
}
