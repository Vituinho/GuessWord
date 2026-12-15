import Link from "next/link";
import { Badge, Button, EmptyState, Field, Pagination, ProgressBar, SelectField } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getList, getLists } from "@/server/vocabulary/lists";
import { CreateList } from "@/features/dashboard/create-list";
import { listWords } from "@/server/vocabulary/library";
import { EditListControls, ListItemButton } from "@/features/vocabulary-controls";

export const metadata = { title: "Listas · GuessWord" };

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ id?: string; offset?: string; buscar?: string; origem?: string; resultados?: string }> }) {
  const user = await requirePlatformUser();
  const { id, offset: raw, buscar, origem, resultados } = await searchParams;
  const offset = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  if (id) {
    const list = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? await getList(user.id, id, { offset, limit: 20 }) : null;
    const search = typeof buscar === "string" ? buscar.trim().slice(0, 100) : "";
    const view = origem === "studied" ? "studied" : "current";
    const resultsOffset = resultados && /^\d{1,6}$/.test(resultados) ? Number(resultados) : 0;
    const matches = list && search ? await listWords(user.id, { view, search, offset: resultsOffset, limit: 10 }) : null;
    const matchHref = (position: number) => `/listas?${new URLSearchParams({ id, buscar: search, origem: view, resultados: String(position), offset: String(offset) })}`;
    return <><h1>{list?.name ?? "Lista indisponível"}</h1><p><Link className="gw-text-link" href="/listas">Voltar às suas listas</Link></p>
      {list && <><section className="gw-panel"><div className="gw-panel-heading"><h2>Progresso da lista</h2><EditListControls key={`${list.id}:${list.name}:${list.description}`} id={list.id} name={list.name} description={list.description} /></div>
        {list.description && <p>{list.description}</p>}<p>Palavras na lista: {list.progress.words} · {list.progress.studied} estudadas · {list.progress.known} conhecidas</p>
        <ProgressBar label="Palavras conhecidas na lista" value={list.progress.words ? 100 * list.progress.known / list.progress.words : 0} />
        {list.items.length ? <ul className="gw-list">{list.items.map(item => <li className="gw-row" key={item.id}><div><Link href={`/vocabulario?palavra=${item.id}`} className="gw-text-link" lang="en">{item.word}</Link> <Badge>{item.progress.known ? "Conhecida" : item.progress.attempts ? "Estudada" : item.level}</Badge></div><ListItemButton listId={list.id} wordId={item.id} present /></li>)}</ul> : <EmptyState title="Lista vazia">Ainda não há palavras nesta lista.</EmptyState>}
        <Pagination previous={offset ? `/listas?id=${id}&offset=${Math.max(0, offset - 20)}` : undefined} next={list.nextOffset === null ? undefined : `/listas?id=${id}&offset=${list.nextOffset}`} />
      </section><section className="gw-panel"><h2>Adicionar palavras</h2>
        <form className="gw-filters" action="/listas">
          <input type="hidden" name="id" value={list.id} />
          <Field id="list-search" label="Buscar no vocabulário" name="buscar" defaultValue={search} required maxLength={100} />
          <SelectField label="Coleção" name="origem" defaultValue={view}><option value="current">Nível atual</option><option value="studied">Minhas palavras</option></SelectField>
          <Button>Buscar</Button>
        </form>
        {matches && (matches.items.length ? <ul className="gw-list">{matches.items.map(word => <li className="gw-row" key={word.id}>
          <span lang="en">{word.word}</span>{list.items.some(item => item.id === word.id)
            ? <Badge>Já está na lista</Badge>
            : <ListItemButton listId={list.id} wordId={word.id} present={false} />}
        </li>)}</ul> : <EmptyState title="Nenhuma palavra encontrada">Tente outro termo ou outra coleção.</EmptyState>)}
        {matches && <Pagination previous={resultsOffset ? matchHref(Math.max(0, resultsOffset - 10)) : undefined} next={matches.nextOffset === null ? undefined : matchHref(matches.nextOffset)} />}
      </section></>}</>;
  }
  const lists = await getLists(user.id, { offset, limit: 20 });
  return <><h1>Listas</h1><p>Organize suas palavras em coleções privadas.</p><section className="gw-panel">
    <div className="gw-panel-heading"><h2>Suas listas</h2><CreateList /></div>
    {lists.items.length ? <ul className="gw-list">{lists.items.map(list => <li className="gw-row" key={list.id}><div className="gw-collection">
        <Link className="gw-text-link" href={`/listas?id=${list.id}`}>{list.name}</Link>
        <p>{list.progress.known} de {list.progress.words} conhecidas · {list.progress.studied} estudadas</p>
        <ProgressBar label={`Progresso de ${list.name}`} value={list.progress.words ? 100 * list.progress.known / list.progress.words : 0} />
      </div></li>)}</ul>
      : <EmptyState title="Nenhuma lista criada">Crie uma lista para organizar as palavras que quer praticar.</EmptyState>}
    <Pagination previous={offset ? `/listas?offset=${Math.max(0, offset - 20)}` : undefined} next={lists.nextOffset === null ? undefined : `/listas?offset=${lists.nextOffset}`} />
    </section></>;
}
