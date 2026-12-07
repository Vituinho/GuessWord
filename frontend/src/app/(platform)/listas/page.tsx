import Link from "next/link";
import { EmptyState, Pagination } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getList, getLists } from "@/server/vocabulary/lists";
import { CreateList } from "@/features/dashboard/create-list";

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ id?: string; offset?: string }> }) {
  const user = await requirePlatformUser();
  const { id, offset: raw } = await searchParams;
  const offset = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  if (id) {
    const list = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? await getList(user.id, id, { offset, limit: 20 }) : null;
    return <><h1>{list?.name ?? "Lista indisponível"}</h1><p><Link href="/listas">Voltar às suas listas</Link></p>
      {list && <section className="gw-panel"><p>{list.description}</p><p>{list.progress.words} palavras · {list.progress.known} conhecidas</p>
        {list.items.length ? <ul className="gw-list">{list.items.map(item => <li className="gw-row" key={item.id}><strong lang="en">{item.word}</strong><span>{item.level}</span></li>)}</ul> : <EmptyState title="Lista vazia">Ainda não há palavras nesta lista.</EmptyState>}
        <Pagination previous={offset ? `/listas?id=${id}&offset=${Math.max(0, offset - 20)}` : undefined} next={list.nextOffset === null ? undefined : `/listas?id=${id}&offset=${list.nextOffset}`} />
      </section>}</>;
  }
  const lists = await getLists(user.id, { offset, limit: 20 });
  return <><h1>Listas</h1><p>Organize suas palavras em coleções privadas.</p><section className="gw-panel">
    <div className="gw-panel-heading"><h2>Suas listas</h2><CreateList /></div>
    {lists.items.length ? <ul className="gw-list">{lists.items.map(list => <li className="gw-row" key={list.id}><Link href={`/listas?id=${list.id}`}><strong>{list.name}</strong></Link><span>{list.progress.words} palavras</span></li>)}</ul>
      : <EmptyState title="Nenhuma lista criada">Crie uma lista para organizar as palavras que quer praticar.</EmptyState>}
    <Pagination previous={offset ? `/listas?offset=${Math.max(0, offset - 20)}` : undefined} next={lists.nextOffset === null ? undefined : `/listas?offset=${lists.nextOffset}`} />
    </section></>;
}
