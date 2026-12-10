"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Notice } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";

async function mutate(path: string, method: string, data?: object) {
  const response = await fetch(`/api/vocabulary/${path}`, {
    method,
    ...(data ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}),
  });
  if (!response.ok) throw new Error();
}

function useMutation() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function run(action: () => Promise<void>, after?: () => void) {
    if (pending) return;
    setPending(true);
    setMessage("");
    try { await action(); after?.(); router.refresh(); }
    catch { setMessage("Não foi possível salvar a alteração. Tente novamente."); }
    finally { setPending(false); }
  }
  return { pending, run, error: message && <Notice tone="error">{message}</Notice> };
}

export function FavoriteButton({ id, favorite }: { id: number; favorite: boolean }) {
  const { pending, error, run } = useMutation();
  const [selected, setSelected] = useState(favorite);
  return <div><Button variant="secondary" aria-pressed={selected} disabled={pending}
    onClick={() => void run(() => mutate(`favorites/${id}`, selected ? "DELETE" : "PUT"), () => setSelected(!selected))}>
    {selected ? "Remover dos favoritos" : "Favoritar"}
  </Button>{error}</div>;
}

export function ListItemButton({ listId, wordId, present }: { listId: string; wordId: number; present: boolean }) {
  const { pending, error, run } = useMutation();
  const [added, setAdded] = useState(false);
  return <div><Button variant="secondary" disabled={pending}
    onClick={() => void run(() => mutate(`lists/${listId}/${wordId}`, present ? "DELETE" : "PUT"), () => { if (!present) setAdded(true); })}>
    {present ? "Remover palavra" : "Adicionar palavra"}
  </Button>{added && <Notice tone="success">Palavra adicionada.</Notice>}{error}</div>;
}

export function EditListControls({ id, name, description }: { id: string; name: string; description: string | null }) {
  const { pending, error, run } = useMutation();
  const router = useRouter();
  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void run(() => mutate(`lists/${id}`, "PATCH", Object.fromEntries(new FormData(form))), () => form.closest("dialog")?.close());
  }
  return <div className="gw-actions">
    <Modal label="Editar lista" title="Editar lista">
      <form className="gw-form" onSubmit={edit}>
        <Field id="edit-list-name" name="name" label="Nome da lista" required maxLength={80} defaultValue={name} />
        <Field id="edit-list-description" name="description" label="Descrição" maxLength={500} defaultValue={description ?? ""} />
        {error}<Button disabled={pending}>Salvar alterações</Button>
      </form>
    </Modal>
    <Modal label="Excluir lista" title="Excluir esta lista?">
      <p>As palavras e seu progresso de estudo continuarão no vocabulário.</p>
      {error}<Button disabled={pending} onClick={() => void run(() => mutate(`lists/${id}`, "DELETE"), () => router.replace("/listas"))}>Confirmar exclusão</Button>
    </Modal>
  </div>;
}
