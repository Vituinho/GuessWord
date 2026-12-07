import { Badge, Button, EmptyState, Field, Pagination, SelectField, Table } from "@/components/ui/primitives";
import { WORD_VIEWS, type WordView } from "@/domain/vocabulary/library";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { listWords } from "@/server/vocabulary/library";

const labels: Partial<Record<WordView, string>> = { current: "Nível atual", studied: "Minhas palavras", known: "Conhecidas", lost: "Perdidas", favorites: "Favoritas" };
export default async function VocabularyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePlatformUser();
  const query = await searchParams;
  const view = typeof query.view === "string" && WORD_VIEWS.includes(query.view as WordView) && labels[query.view as WordView] ? query.view as WordView : "current";
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const partOfSpeech = typeof query.partOfSpeech === "string" ? query.partOfSpeech.trim().slice(0, 80) : "";
  const offset = typeof query.offset === "string" && /^\d{1,6}$/.test(query.offset) ? Number(query.offset) : 0;
  const limit = 20;
  const result = await listWords(user.id, { view, search, partOfSpeech, offset, limit });
  const href = (position: number) => `/vocabulario?${new URLSearchParams({ view, search, partOfSpeech, offset: String(position) })}`;
  return <><h1>Vocabulário</h1><p>Consulte seu nível atual ou encontre palavras que você já estudou.</p>
    <section className="gw-panel"><form className="gw-filters" action="/vocabulario">
      <SelectField label="Coleção" name="view" defaultValue={view}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
      <Field id="word-search" name="search" label="Buscar palavra" type="search" defaultValue={search} maxLength={100} />
      <Field id="speech" name="partOfSpeech" label="Classe gramatical" defaultValue={partOfSpeech} placeholder="ex.: noun" maxLength={80} />
      <Button>Filtrar</Button>
    </form>
    {result.items.length ? <Table headers={["Palavra", "Classe", "Nível", "Situação"]}>
      {result.items.map(word => <tr key={word.id}><td lang="en"><strong>{word.word}</strong></td><td>{word.partOfSpeech ?? "—"}</td><td>{word.level}</td>
        <td><Badge>{word.progress.known ? "Conhecida" : word.progress.lost ? "Perdida" : word.progress.attempts ? "Em estudo" : "Ainda não estudada"}</Badge></td></tr>)}
    </Table> : <EmptyState title="Nenhuma palavra encontrada">Altere a busca ou selecione outra coleção.</EmptyState>}
    <Pagination previous={offset ? href(Math.max(0, offset - limit)) : undefined} next={result.nextOffset === null ? undefined : href(result.nextOffset)} />
    </section></>;
}
