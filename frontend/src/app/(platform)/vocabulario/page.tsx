import { learningLabel as status } from "@/domain/learning/policy";
import { getLists } from "@/server/vocabulary/lists";
import { CreateList } from "@/features/dashboard/create-list";
import Link from "next/link";
import { Badge, Button, EmptyState, Field, Pagination, ProgressBar, SelectField, Table } from "@/components/ui/primitives";
import { WORD_VIEWS, type WordView } from "@/domain/vocabulary/library";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getProgress, getWord, listWords } from "@/server/vocabulary/library";
import { FavoriteButton, LibraryFilters, ListItemButton } from "@/features/vocabulary-controls";
import { WordPronunciation } from "@/features/synthesized-pronunciation";
import type { LexicalContent } from "@/domain/vocabulary/curation";
import { CEFR_LEVELS } from "@/domain/vocabulary/levels";

const labels: Partial<Record<WordView, string>> = { current: "Biblioteca", studied: "Minhas palavras", known: "Conhecidas", lost: "Perdidas", favorites: "Favoritas", due: "Revisões pendentes" };
const formatDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export const metadata = { title: "Vocabulário · GuessWord" };

export default async function VocabularyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePlatformUser();
  const query = await searchParams;
  const view = typeof query.view === "string" && WORD_VIEWS.includes(query.view as WordView) && labels[query.view as WordView] ? query.view as WordView : "current";
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const level = CEFR_LEVELS.find(value => value === query.cefr);
  const cefr = level ?? (query.cefr === "all" ? "all" : "");
  const partOfSpeech = typeof query.partOfSpeech === "string" ? query.partOfSpeech.trim().slice(0, 80) : "";
  const offset = typeof query.offset === "string" && /^\d{1,6}$/.test(query.offset) ? Number(query.offset) : 0;
  const filters = new URLSearchParams({ view, search, cefr, partOfSpeech, offset: String(offset) });
  if (typeof query.palavra === "string") {
    const id = Number(query.palavra);
    const word = /^\d+$/.test(query.palavra) && id > 0 && id <= 2147483647 ? await getWord(user.id, id) : null;
    const position = typeof query.listas === "string" && /^\d{1,6}$/.test(query.listas) ? Number(query.listas) : 0;
    const lists = word ? await getLists(user.id, { offset: position, limit: 10 }, word.id) : null;
    const listPage = (n: number) => `/vocabulario?${filters}&palavra=${id}&listas=${n}#colecoes`;
    const content = (word?.metadata as {
      curation?: LexicalContent & { classification?: { estimated?: boolean } };
    } | null)?.curation;
    return <>
      <Link className="gw-text-link" href={`/vocabulario?${filters}`}>Voltar ao vocabulário</Link>
      {word ? <>
        <div className="gw-detail-header"><div><h1 lang="en">{word.word}</h1><p>{word.level}{content?.classification?.estimated ? " · Nível estimado" : ""}{word.partOfSpeech ? ` · ${word.partOfSpeech}` : ""}{word.phonetic ? ` · ${word.phonetic}` : ""}</p></div>
          <FavoriteButton key={word.id} id={word.id} favorite={word.progress.isFavorite} />
        </div>
        <section className="gw-panel gw-word-content" aria-label="Conteúdo da palavra">
          <div><h2>Pronúncia</h2>
            {content?.phonetic_us && <p>Inglês americano <span lang="en">{[content.phonetic_us, ...(content.phonetic_us_variants ?? [])].join(" · ")}</span></p>}
            {content?.phonetic_uk && <p>Inglês britânico <span lang="en">{[content.phonetic_uk, ...(content.phonetic_uk_variants ?? [])].join(" · ")}</span></p>}
            <WordPronunciation word={word.word} audioUrl={word.audioUrl} />
          </div>
          {word.definitionPt && <div><h2>Significado em português</h2><p>{word.definitionPt}</p></div>}
          <div><h2>Definição em inglês</h2><p lang="en">{word.definition}</p></div>
          <div><h2>Exemplo</h2><p lang="en">{word.example}</p>{word.exampleTranslation && <p>{word.exampleTranslation}</p>}</div>
          {([["synonyms", "Sinônimos no contexto"], ["antonyms", "Antônimos no contexto"], ["collocations", "Combinações comuns"]] as const).map(([field, label]) =>
            content?.[field]?.length ? <div key={field}><h2>{label}</h2><ul className="gw-actions">{content[field].map(term => <li key={term} lang="en"><Badge>{term}</Badge></li>)}</ul></div> : null)}
        </section>
        {lists && <section className="gw-panel" id="colecoes">
          <div className="gw-panel-heading"><h2>Minhas listas</h2><CreateList wordId={word.id} /></div>
          <p>Ao criar uma lista aqui, você já salva esta palavra nela.</p>
          <ul className="gw-list">{lists.items.map(list => <li className="gw-row" key={list.id}>
            <Link className="gw-text-link" href={`/listas?id=${list.id}`}>{list.name}</Link>
            <ListItemButton key={word.id} listId={list.id} wordId={word.id} present={Boolean(list.member)} toggle />
          </li>)}</ul>
          <Pagination previous={position ? listPage(Math.max(0, position - 10)) : undefined} next={lists.nextOffset === null ? undefined : listPage(lists.nextOffset)} />
        </section>}
        <section className="gw-panel"><div className="gw-panel-heading"><h2>Seu progresso</h2><Badge>{status(word.progress)}</Badge></div>
          <dl className="gw-list"><div className="gw-row"><dt>Acertos</dt><dd>{word.progress.correctAttempts}</dd></div>
          <div className="gw-row"><dt>Erros</dt><dd>{word.progress.incorrectAttempts}</dd></div>
          <div className="gw-row"><dt>Acertos consecutivos</dt><dd>{word.progress.consecutiveCorrect}</dd></div>
          {word.progress.nextReviewAt && <div className="gw-row"><dt>Próxima revisão</dt><dd><time dateTime={word.progress.nextReviewAt.toISOString()}>{formatDate.format(word.progress.nextReviewAt)}</time></dd></div>}</dl>
        </section>
      </> : <EmptyState title="Palavra indisponível">Volte à biblioteca para escolher outra palavra.</EmptyState>}
    </>;
  }
  const limit = 20;
  const listView = view === "current" && cefr ? "catalog" : view;
  const [result, progress] = await Promise.all([listWords(user.id, { view: listView, cefr: level, search, partOfSpeech, offset, limit }), getProgress(user.id)]);
  const current = progress.byLevel.find(level => level.level === progress.currentLevel);
  const href = (position: number) => `/vocabulario?${new URLSearchParams({ view, search, cefr, partOfSpeech, offset: String(position) })}`;
  return <><h1>Vocabulário</h1><p>Consulte o catálogo por nível e acompanhe as palavras que você já praticou.</p>
    {current && <div className="gw-feature gw-library-progress"><div className="gw-panel-heading"><Badge>{current.level}</Badge><span>{current.known} de {current.total} palavras conhecidas</span></div>
      <ProgressBar label="Palavras conhecidas no nível" value={current.total ? 100 * current.known / current.total : 0} /></div>}
    <section className="gw-panel gw-library"><form key={filters.toString()} className="gw-filters" action="/vocabulario">
      <input type="hidden" name="view" value={view} />
      <Field id="word-search" name="search" label="Buscar palavra ou significado" type="search" placeholder="Ex.: bread ou pão" defaultValue={search} maxLength={100} />
      <LibraryFilters active={Boolean(cefr || partOfSpeech)}>
        <SelectField name="cefr" label="Nível CEFR" defaultValue={view === "current" ? cefr : level ?? ""}>
          <option value="">{view === "current" ? "Nível atual" : "Todos os níveis"}</option>
          {view === "current" && <option value="all">Todos os níveis</option>}
          {CEFR_LEVELS.map(value => <option key={value} value={value}>{value}</option>)}
        </SelectField>
        <Field id="speech" name="partOfSpeech" label="Classe gramatical" defaultValue={partOfSpeech} placeholder="ex.: noun" maxLength={80} />
      </LibraryFilters>
      <Button>Filtrar</Button>
      {(search || cefr || partOfSpeech) && <Link className="gw-text-link" href={`/vocabulario?view=${view}`}>Limpar filtros</Link>}
    </form>
    <nav className="gw-categories" aria-label="Categorias de vocabulário">
      {Object.entries(labels).map(([value, label]) => <Link key={value} aria-current={value === view ? "page" : undefined} href={`/vocabulario?${new URLSearchParams({ view: value, search, cefr: level ?? "", partOfSpeech })}`}>{label}</Link>)}
    </nav>
    {result.items.length ? <>
      <p className="gw-results" role="status">Página {Math.floor(offset / limit) + 1} · {result.items.length} {result.items.length === 1 ? "palavra" : "palavras"} nesta página</p>
      <Table headers={["Palavra", "Classe", "Nível", "Situação", "Favorito"]}>
        {result.items.map(word => <tr key={word.id}><td lang="en"><Link className="gw-text-link" href={`/vocabulario?${filters}&palavra=${word.id}`}>{word.word}</Link></td><td>{word.partOfSpeech ?? "—"}</td><td>{word.level}</td>
          <td><span className="gw-badge" data-state={word.progress.known ? "known" : word.progress.lost ? "lost" : word.progress.attempts ? "learning" : "new"}>{status(word.progress)}</span></td>
          <td><FavoriteButton id={word.id} favorite={word.progress.isFavorite} compactWord={word.word} /></td></tr>)}
      </Table></> : <EmptyState title="Nenhuma palavra encontrada">Altere a busca ou selecione outra coleção.</EmptyState>}
    <Pagination previous={offset ? href(Math.max(0, offset - limit)) : undefined} next={result.nextOffset === null ? undefined : href(result.nextOffset)} />
    </section></>;
}
