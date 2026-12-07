"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button } from "./primitives";

export function Modal({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <><Button variant="secondary" onClick={() => dialog.current?.showModal()}>{label}</Button>
    <dialog className="gw-dialog" ref={dialog} aria-labelledby={id}><h2 id={id}>{title}</h2>{children}
      <form method="dialog"><Button variant="secondary">Fechar</Button></form>
    </dialog></>;
}

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return <span className="gw-tooltip"><span tabIndex={0} aria-describedby={id}>{children}</span><span id={id} role="tooltip">{label}</span></span>;
}
