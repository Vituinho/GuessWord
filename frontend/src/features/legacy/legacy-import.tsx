"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button, EmptyState, Notice } from "@/components/ui/primitives";
import {
  isLegacyKey, legacyFile, MAX_IMPORT_BYTES, readLegacyFile, readLegacyProfiles,
  type ImportReport, type LegacyProfile, type StoredEntry,
} from "@/domain/learning/legacy";

// The data of the first version is only read. This key, of our own, records what was already offered.
const SEEN_KEY = "guessword-import-seen";
const number = new Intl.NumberFormat("pt-BR");
const plural = (count: number, one: string, many: string) => `${number.format(count)} ${count === 1 ? one : many}`;

function snapshot(): string {
  try {
    const found: StoredEntry[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)!;
      if (isLegacyKey(key)) found.push([key, localStorage.getItem(key) ?? ""]);
    }
    return JSON.stringify([found.sort(([a], [b]) => a < b ? -1 : 1), seen()]);
  } catch { return EMPTY; } // Storage can be blocked by the browser.
}
const EMPTY = "[[],[]]";
function seen(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(item => typeof item === "string") : [];
  } catch { return []; }
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
/** New answers in the first version, after a return to it, make the profile be offered again. */
const mark = (profile: LegacyProfile) => `${profile.id}:${profile.attempts}:${Object.keys(profile.wordProgress).length}`;
function markSeen(profiles: LegacyProfile[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seen(), ...profiles.map(mark)])]));
    window.dispatchEvent(new Event("storage"));
  } catch { /* The offer just appears again. */ }
}

function useBrowserProgress() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  return useMemo(() => {
    const [entries, marks] = JSON.parse(raw) as [StoredEntry[], string[]];
    const { profiles, unreadable } = readLegacyProfiles(entries);
    return { profiles, unreadable, pending: profiles.filter(profile => !marks.includes(mark(profile))) };
  }, [raw]);
}

function download(profiles: LegacyProfile[], unreadable: string[]) {
  const url = URL.createObjectURL(new Blob([legacyFile(profiles, unreadable, new Date())], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `guessword-progresso-${new Date().toISOString().slice(0, 10)}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function LegacyNotice({ signedIn = false }: { signedIn?: boolean }) {
  const { profiles, unreadable, pending } = useBrowserProgress();
  if (!pending.length) return null;
  const words = Math.max(...pending.map(profile => Object.keys(profile.wordProgress).length));
  return <section className="gw-panel gw-legacy" aria-labelledby="legacy-title">
    <h2 id="legacy-title">Seu progresso anterior está neste navegador</h2>
    <p>Encontramos {plural(words, "palavra estudada", "palavras estudadas")} na primeira versão do GuessWord.{" "}
      {signedIn ? "Você pode trazer esse progresso para a sua conta."
        : "As contas antigas não existem mais, mas esse progresso pode ser levado para uma conta nova."}</p>
    <div className="gw-account-actions">
      {signedIn ? <Link className="gw-button gw-primary" href="/importar">Conferir e importar</Link>
        : <Button type="button" variant="secondary" onClick={() => download(profiles, unreadable)}>Baixar uma cópia</Button>}
      {signedIn && <Button type="button" variant="secondary" onClick={() => markSeen(pending)}>Agora não</Button>}
    </div>
  </section>;
}

async function send(profile: LegacyProfile, apply: boolean): Promise<ImportReport> {
  const response = await fetch("/api/progress/import", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wordProgress: profile.wordProgress, apply }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.message ?? "Não foi possível falar com o servidor. Nada foi alterado; tente novamente.");
  return result;
}

function ProfileCard({ profile, title }: { profile: LegacyProfile; title: string }) {
  const router = useRouter();
  const [report, setReport] = useState<ImportReport | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function run(apply: boolean) {
    setPending(true);
    setError("");
    try {
      setReport(await send(profile, apply));
      if (apply) { markSeen([profile]); router.refresh(); }
    } catch (cause) {
      setError(cause instanceof TypeError ? "Falha na conexão. Tente novamente: repetir a importação não duplica nada."
        : cause instanceof Error ? cause.message : "Tente novamente.");
    } finally { setPending(false); }
  }

  return <section className="gw-panel" aria-label={title}>
    <h2>{title}</h2>
    <dl className="gw-list">
      <div className="gw-row"><dt>Palavras com progresso</dt><dd>{number.format(Object.keys(profile.wordProgress).length)}</dd></div>
      <div className="gw-row"><dt>Respostas</dt><dd>{number.format(profile.attempts)} ({plural(profile.correct, "acerto", "acertos")})</dd></div>
      <div className="gw-row"><dt>XP e melhor sequência</dt><dd>{number.format(profile.xp)} XP · {plural(profile.bestStreak, "dia", "dias")}</dd></div>
      <div className="gw-row"><dt>Últimas respostas guardadas</dt><dd>{profile.recentAnswers} de no máximo 24</dd></div>
    </dl>
    {report && <div role="status" data-testid="import-report">
      {report.applied ? <Notice tone="success">{report.imported
        ? `Importação concluída: ${plural(report.imported, "palavra atualizada", "palavras atualizadas")} na sua conta.`
        : "Sua conta já tinha todo este progresso. Nada foi alterado."}</Notice>
        : <p>{report.imported ? "Confira o que vai mudar na sua conta:" : "Não há nada novo para importar."}</p>}
      <ul className="gw-account-data">
        {report.imported > 0 && <li>{plural(report.imported, "palavra", "palavras")}, com {plural(report.attempts, "resposta", "respostas")} e {plural(report.correct, "acerto", "acertos")}</li>}
        {report.known > 0 && <li>{plural(report.known, "delas conta", "delas contam")} como conhecida{report.known > 1 && "s"}: dois acertos seguidos</li>}
        {report.present > 0 && <li>{plural(report.present, "palavra já estava", "palavras já estavam")} na conta, com dados iguais ou mais completos</li>}
        {report.unknown > 0 && <li>{plural(report.unknown, "palavra não existe", "palavras não existem")} no catálogo original e {report.unknown === 1 ? "ficou" : "ficaram"} de fora</li>}
        {report.invalid > 0 && <li>{plural(report.invalid, "registro está danificado", "registros estão danificados")} e {report.invalid === 1 ? "ficou" : "ficaram"} de fora</li>}
      </ul>
    </div>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="gw-account-actions">
      {!report && <Button type="button" disabled={pending} onClick={() => run(false)}>{pending ? "Conferindo…" : "Conferir importação"}</Button>}
      {report && !report.applied && report.imported > 0 && <Button type="button" disabled={pending} onClick={() => run(true)}>{pending ? "Importando…" : `Importar ${plural(report.imported, "palavra", "palavras")}`}</Button>}
      {report?.applied && <Link className="gw-button gw-primary" href="/progresso">Ver meu progresso</Link>}
    </div>
  </section>;
}

export function LegacyImport() {
  const { profiles, unreadable } = useBrowserProgress();
  const [file, setFile] = useState<{ name: string; profiles: LegacyProfile[] } | null>(null);
  const [error, setError] = useState("");
  return <>
    {profiles.length ? profiles.map((profile, index) => <ProfileCard key={profile.id} profile={profile}
      title={profile.name ? `Progresso de ${profile.name} neste navegador` : profiles.length > 1 ? `Progresso ${index + 1} neste navegador` : "Progresso neste navegador"} />)
      : <section className="gw-panel"><EmptyState title="Nenhum progresso anterior neste navegador">
        O progresso ficava guardado em cada navegador. Abra esta página no aparelho em que você jogava ou use um arquivo exportado.</EmptyState></section>}
    {unreadable.length > 0 && <Notice tone="error">{plural(unreadable.length, "registro deste navegador está danificado", "registros deste navegador estão danificados")}. A cópia baixada inclui o conteúdo original.</Notice>}
    <section className="gw-panel">
      <h2>Arquivo de progresso</h2>
      <p>Use um arquivo para levar o progresso de outro aparelho ou para guardar uma cópia.</p>
      <label className="gw-field"><span>Importar de um arquivo JSON</span>
        <input className="gw-input" type="file" accept=".json,application/json" onChange={async event => {
          const chosen = event.target.files?.[0];
          setFile(null);
          setError("");
          if (!chosen) return;
          const found = chosen.size <= MAX_IMPORT_BYTES ? readLegacyFile(await chosen.text()) : null;
          if (!found) setError("Este arquivo não é um progresso da primeira versão do GuessWord.");
          else if (!found.length) setError("O arquivo não tem nenhuma palavra estudada.");
          else setFile({ name: chosen.name, profiles: found });
        }} /></label>
      {error && <Notice tone="error">{error}</Notice>}
      {(profiles.length > 0 || unreadable.length > 0) && <Button type="button" variant="secondary" onClick={() => download(profiles, unreadable)}>Baixar o progresso deste navegador</Button>}
    </section>
    {file?.profiles.map((profile, index) => <ProfileCard key={`${file.name}-${profile.id}`} profile={profile}
      title={file.profiles.length > 1 ? `Progresso ${index + 1} do arquivo` : "Progresso do arquivo"} />)}
  </>;
}
