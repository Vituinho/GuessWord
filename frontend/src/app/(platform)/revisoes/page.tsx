import { learningLabel } from "@/domain/learning/policy";
import { getNextReview } from "@/server/vocabulary/library";
import Link from "next/link";
import { Badge, ButtonLink, EmptyState, Pagination } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { listWords } from "@/server/vocabulary/library";
const formatDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export const metadata = { title: "Revisões · GuessWord" };

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ offset?: string }> }) {
  const user = await requirePlatformUser();
  const { offset: raw } = await searchParams;
  const offset = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  const queue = await listWords(user.id, { offset, limit: 20, view: "due" });
  const next = !queue.items.length && !offset ? await getNextReview(user.id) : null;
  return <><h1>Revisões</h1><p>Pratique palavras com revisão vencida. A fila começa pelas datas mais antigas.</p>
    <section className="gw-panel">{queue.items.length ? <>
      <ButtonLink href="/aprender?fila=revisao">Iniciar revisão</ButtonLink>
      <ul className="gw-list">{queue.items.map(word => <li className="gw-row" key={word.id}>
        <div><Link className="gw-text-link" lang="en" href={`/vocabulario?view=due&palavra=${word.id}`}>{word.word}</Link> <Badge>{word.level}</Badge> <Badge>{learningLabel(word.progress)}</Badge>
        {word.progress.nextReviewAt && <p>Vencida em <time dateTime={word.progress.nextReviewAt.toISOString()}>{formatDate.format(word.progress.nextReviewAt)}</time></p>}</div>
        {word.progress.incorrectAttempts > 0 && <span className="gw-review-errors">{word.progress.incorrectAttempts} {word.progress.incorrectAttempts === 1 ? "erro" : "erros"}</span>}
      </li>)}</ul>
    </> : <><EmptyState title={offset ? "Nenhuma revisão nesta página" : "Revisões em dia"}>{next ? <>Próxima revisão em <time dateTime={next.toISOString()}>{formatDate.format(next)}</time> (Brasília).</> : "As próximas revisões aparecem aqui assim que chegarem à data programada."}</EmptyState>
      {!offset && <ButtonLink href="/aprender">Praticar vocabulário</ButtonLink>}</>}
    <Pagination previous={offset ? `/revisoes?offset=${Math.max(0, offset - 20)}` : undefined} next={queue.nextOffset === null ? undefined : `/revisoes?offset=${queue.nextOffset}`} />
    </section></>;
}
