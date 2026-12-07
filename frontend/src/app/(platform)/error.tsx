"use client";
import { Button, Notice } from "@/components/ui/primitives";
export default function PlatformError({ reset }: { reset: () => void }) {
  return <><h1>Não foi possível carregar esta página</h1><Notice tone="error">Tente novamente em instantes.</Notice><Button onClick={reset}>Tentar novamente</Button></>;
}
