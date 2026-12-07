import { Badge, EmptyState, Pagination, Table } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getHistory, getProgress } from "@/server/vocabulary/library";

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ offset?: string }> }) {
  const user = await requirePlatformUser();
  const { offset: raw } = await searchParams;
  const offset = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  const [progress, history] = await Promise.all([getProgress(user.id), getHistory(user.id, { limit: 20, offset }, "desc")]);
  const format = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return <><h1>Meu progresso</h1><p>Acompanhe o vocabulário que você estudou e consulte suas tentativas.</p>
    <section className="gw-panel"><h2>Progresso por nível</h2><Table headers={["Nível", "Estudadas", "Conhecidas", "Perdidas", "Status"]}>
      {progress.byLevel.map(row => <tr key={row.level}><th scope="row">{row.level}</th><td>{row.studied}</td><td>{row.known} / {row.total}</td><td>{row.lost}</td><td><Badge>{row.completed ? "Concluído" : row.level === progress.currentLevel ? "Atual" : "Bloqueado"}</Badge></td></tr>)}
    </Table></section>
    <section className="gw-panel"><h2>Histórico</h2>{history.items.length ? <Table headers={["Palavra", "Resultado", "Data"]}>
      {history.items.map(row => <tr key={row.id}><td lang="en">{row.word.word}</td><td>{row.correct ? "Acerto" : row.timedOut ? "Tempo esgotado" : "Erro"}</td><td><time dateTime={row.createdAt.toISOString()}>{format.format(row.createdAt)}</time></td></tr>)}
    </Table> : <EmptyState title="Nenhuma tentativa nesta página">O histórico é atualizado quando você envia uma resposta.</EmptyState>}
    <Pagination previous={offset ? `/progresso?offset=${Math.max(0, offset - 20)}` : undefined} next={history.nextOffset === null ? undefined : `/progresso?offset=${history.nextOffset}`} />
    </section></>;
}
