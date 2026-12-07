import { ButtonLink, EmptyState, Pagination } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { listWords } from "@/server/vocabulary/library";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ offset?: string }> }) {
  const user = await requirePlatformUser();
  const { offset: raw } = await searchParams;
  const offset = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  const queue = await listWords(user.id, { offset, limit: 20, view: "due" });
  return <><h1>Revisões</h1><p>Pratique as palavras com revisão marcada para hoje ou antes.</p>
    <section className="gw-panel">{queue.items.length ? <>
      <ButtonLink href="/aprender?fila=revisao">Iniciar revisão</ButtonLink>
      <ul className="gw-list">{queue.items.map(word => <li className="gw-row" key={word.id}><strong lang="en">{word.word}</strong><span>{word.level}</span></li>)}</ul>
    </> : <EmptyState title="Nenhuma revisão nesta página">As próximas revisões aparecem aqui assim que chegarem à data programada.</EmptyState>}
    <Pagination previous={offset ? `/revisoes?offset=${Math.max(0, offset - 20)}` : undefined} next={queue.nextOffset === null ? undefined : `/revisoes?offset=${queue.nextOffset}`} />
    </section></>;
}
