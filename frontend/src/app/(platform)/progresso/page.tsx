import Link from "next/link";
import { Badge, Button, EmptyState, Field, Pagination, ProgressBar, SelectField, Table } from "@/components/ui/primitives";
import { LearningChart } from "@/components/ui/learning-chart";
import { ANALYTICS_ZONE, levelCoverage, parseProgressQuery } from "@/domain/learning/analytics";
import { CEFR_LEVELS } from "@/domain/vocabulary/levels";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getLearningAnalytics, getLearningDifficulties } from "@/server/learning/analytics";
import { getHistory, getProgress } from "@/server/vocabulary/library";

const names = ["Beginner", "Elementary", "Intermediate", "Upper Intermediate", "Advanced", "Proficiency"];
const periods = { "7": "7 dias", "30": "30 dias", "90": "90 dias", all: "Todo o período" };
const modeLabels = { typed_with_hints: "Com dicas", typed_without_hints: "Sem dicas", review: "Revisão" };
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: ANALYTICS_ZONE });
const percentage = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const percent = (n: number | null) => n === null ? "—" : percentage.format(n);
const dayLabel = (day: string) => day.split("-").reverse().join("/");
const time = (value: Date | null) => value ? <time dateTime={value.toISOString()}>{date.format(value)}</time> : "—";

export const metadata = { title: "Meu progresso · GuessWord" };

export default async function ProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePlatformUser();
  const { offset, order, period, filters } = parseProgressQuery(await searchParams);
  const [progress, analytics, difficulties, history] = await Promise.all([
    getProgress(user.id), getLearningAnalytics(user.id, period), getLearningDifficulties(user.id),
    getHistory(user.id, { limit: 20, offset }, order, filters),
  ]);
  const current = progress.byLevel.find(row => row.level === progress.currentLevel);
  const goal = current ? levelCoverage(current.level, current.known, current.total) : null;
  const metrics = [
    ["Palavras estudadas", progress.totals.studied], ["Conhecidas", progress.totals.known],
    ["Perdidas", progress.totals.lost], ["Taxa de acerto geral", percent(progress.totals.accuracy)],
    ["Tentativas", progress.totals.attempts], ["Dias estudados", analytics.totals.days],
    ["Revisões pendentes", progress.totals.pendingReviews],
  ];
  const imported = progress.totals.attempts - analytics.totals.attempts;
  const params = (overrides: Record<string, string>) => new URLSearchParams(Object.entries({
    period, order, ...filters, ...overrides,
  }).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const pageLink = (value: number) => `/progresso?${params({ offset: String(value) })}#historico`;
  return <>
    <h1>Meu progresso</h1><p>Veja o que você aprendeu e quais palavras precisam de mais prática.</p>
    <nav className="gw-categories" aria-label="Seções do progresso">
      <Link href="#evolucao">Evolução</Link><Link href="#niveis">Níveis</Link>
      <Link href="#dificuldades">Dificuldades</Link><Link href="#historico">Histórico</Link>
    </nav>
    <section className="gw-feature gw-progress-current" aria-labelledby="nivel-atual">
      <div className="gw-feature-top"><span>Nível atual</span>{current && <Badge>{current.level}</Badge>}</div>
      {current && goal ? <>
        <h2 id="nivel-atual">{current.level} — <span lang="en">{names[CEFR_LEVELS.indexOf(current.level)]}</span></h2>
        <p>{current.known} de {current.total} palavras conhecidas · {percent(goal.coverage)}</p>
        <ProgressBar label="Palavras conhecidas no nível atual" value={goal.coverage * 100} />
        {goal.target !== null && <p>Meta: {goal.target} conhecidas. {goal.remaining ? `Faltam ${goal.remaining} para ${goal.next ? `desbloquear ${goal.next}` : "concluir o C2"}.` : "Meta atingida."}</p>}
      </> : <h2 id="nivel-atual">Todos os níveis concluídos</h2>}
    </section>
    <dl className="gw-metrics gw-progress-metrics" aria-label="Resumo geral">
      {metrics.map(([label, value]) => <div className="gw-metric" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <section className="gw-panel" id="evolucao"><h2>Evolução ao longo do tempo</h2>
      <p>Período inclusivo no fuso de São Paulo. O resumo geral usa todo o histórico.</p>
      {imported > 0 && <p>{imported === 1 ? "1 tentativa importada" : `${imported} tentativas importadas`} da primeira versão {imported === 1 ? "conta" : "contam"} no resumo, mas não {imported === 1 ? "tem" : "têm"} data para aparecer nos gráficos e no histórico.</p>}
      <nav className="gw-categories" aria-label="Período da evolução">{Object.entries(periods).map(([value, label]) =>
        <Link aria-current={period === value ? "page" : undefined} key={value} href={`/progresso?${params({ period: value, offset: String(offset) })}#evolucao`}>{label}</Link>)}</nav>
      {analytics.periodTotals.attempts ? <>
        <p><strong data-testid="period-attempts">{analytics.periodTotals.attempts} tentativas</strong> · {percent(analytics.periodTotals.accuracy)} de acerto no período</p>
        <LearningChart id="activity" title="Atividade diária" description="Uma coluna por dia. Dias sem tentativa aparecem com zero."
          activity points={analytics.daily.map(row => ({ day: row.day, value: row.attempts, errors: row.errors, label: `${dayLabel(row.day)} · ${row.correct} acertos, ${row.errors} erros` }))} />
        <LearningChart id="accuracy" title="Taxa de acerto diária" description="Dias sem tentativa não têm taxa e interrompem a linha."
          ceiling={100} points={analytics.daily.map(row => ({ day: row.day, value: row.accuracy === null ? null : row.accuracy * 100, label: `${dayLabel(row.day)} · ${percent(row.accuracy)}` }))} />
      </> : <EmptyState title="Sem tentativas neste período">Escolha outro período ou pratique uma palavra para registrar atividade.</EmptyState>}
      {analytics.daily.some(row => row.vocabulary > 0) && <>
        <LearningChart id="vocabulary" title="Crescimento do vocabulário estudado" description="O total acumulado aumenta na primeira tentativa registrada de cada palavra."
          points={analytics.daily.map(row => ({ day: row.day, value: row.vocabulary, label: `${dayLabel(row.day)} · ${row.vocabulary} estudadas` }))} />
        <p>O gráfico mostra palavras estudadas. A série de palavras conhecidas não pode ser confirmada sem um histórico completo.</p>
      </>}
      {analytics.periodTotals.attempts > 0 && <details className="gw-chart-data"><summary>Consultar dados diários</summary>
        <Table headers={["Dia", "Tentativas", "Acertos", "Erros", "Taxa", "Estudadas acumuladas"]}>{analytics.daily.map(row =>
          <tr key={row.day}><th scope="row">{dayLabel(row.day)}</th><td>{row.attempts}</td><td>{row.correct}</td><td>{row.errors}</td><td>{percent(row.accuracy)}</td><td>{row.vocabulary}</td></tr>)}</Table>
      </details>}
    </section>
    <section className="gw-panel" id="niveis"><h2>Progresso por nível</h2>
      <Table headers={["Nível", "Disponíveis", "Estudadas", "Conhecidas", "Cobertura", "Situação"]}>
        {progress.byLevel.map(row => <tr key={row.level}><th scope="row">{row.level}</th><td>{row.total}</td><td>{row.studied}</td><td>{row.known}</td>
          <td>{percent(levelCoverage(row.level, row.known, row.total).coverage)}</td><td><Badge>{row.completed ? "Concluído" : row.level === progress.currentLevel ? "Atual" : "Bloqueado"}</Badge></td></tr>)}
      </Table>
    </section>
    <section className="gw-panel"><h2>Desempenho por modalidade</h2>
      <p>Revisões são agrupadas pela fila registrada na sessão.</p>
      {analytics.modes.length ? <Table headers={["Modalidade", "Tentativas", "Acertos", "Erros", "Taxa"]}>
        {Object.entries(modeLabels).map(([mode, label]) => { const data = analytics.modes.find(row => row.mode === mode); return <tr key={mode}><th scope="row">{label}</th><td>{data?.attempts ?? 0}</td><td>{data?.correct ?? 0}</td><td>{data?.errors ?? 0}</td><td>{percent(data?.accuracy ?? null)}</td></tr>; })}
      </Table> : <EmptyState title="Sem desempenho no período">As modalidades aparecem depois das primeiras tentativas.</EmptyState>}
    </section>
    <section className="gw-panel" id="dificuldades"><h2>Palavras com mais erros</h2>
      {difficulties.hardest.length ? <Table headers={["Palavra", "Nível", "Erros", "Tentativas", "Sequência", "Última tentativa", "Próxima revisão"]}>
        {difficulties.hardest.map(row => <tr key={row.id}><th scope="row"><Link className="gw-text-link" lang="en" href={`/vocabulario?palavra=${row.id}`}>{row.word}</Link>{row.definitionPt && <p>{row.definitionPt}</p>}</th><td>{row.level}</td><td>{row.errors}</td><td>{row.attempts}</td><td>{row.streak}</td><td>{time(row.last)}</td><td>{time(row.next)}</td></tr>)}
      </Table> : <EmptyState title="Nenhum erro registrado">As palavras que mais exigirem prática aparecerão aqui.</EmptyState>}
      <h3 className="gw-attention-title">Precisam de atenção</h3>
      {difficulties.attention.length ? <ul className="gw-list">{difficulties.attention.map(row => <li className="gw-row" key={row.id}><Link className="gw-text-link" href={`/vocabulario?palavra=${row.id}`}>{row.word}</Link><span>{row.due ? "Revisão vencida" : "Perdida"} · {row.errors} erros</span></li>)}</ul>
        : <EmptyState title="Sem palavras nesta fila">Revisões vencidas e palavras perdidas aparecerão aqui.</EmptyState>}
      {progress.totals.pendingReviews > 0 && <Link className="gw-text-link" href="/revisoes">Abrir fila de revisões</Link>}
    </section>
    <section className="gw-panel" id="historico"><h2>Histórico</h2><p>Os filtros abaixo afetam somente esta tabela.</p>
      <form key={params({}).toString()} className="gw-filters" action="/progresso#historico">
        <input type="hidden" name="period" value={period} />
        <Field id="history-search" label="Buscar no histórico" name="search" type="search" maxLength={100} defaultValue={filters.search} />
        <SelectField name="result" label="Resultado" defaultValue={filters.result ?? ""}><option value="">Todos</option><option value="correct">Acertos</option><option value="incorrect">Erros respondidos</option><option value="timed_out">Tempo esgotado</option></SelectField>
        <SelectField name="level" label="Nível" defaultValue={filters.level ?? ""}><option value="">Todos</option>{CEFR_LEVELS.map(level => <option key={level}>{level}</option>)}</SelectField>
        <SelectField name="mode" label="Modalidade" defaultValue={filters.mode ?? ""}><option value="">Todas</option>{Object.entries(modeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
        <SelectField name="order" label="Ordenar por data" defaultValue={order}><option value="desc">Mais recentes</option><option value="asc">Mais antigas</option></SelectField>
        <Button>Filtrar histórico</Button>
        {(filters.search || filters.mode || filters.level || filters.result || offset > 0) && <Link className="gw-text-link" href={`/progresso?period=${period}#historico`}>Limpar filtros</Link>}
      </form>
      {history.items.length ? <Table headers={["Palavra", "Resposta", "Resultado", "Modalidade", "Nível", "Data", "Tempo"]}>
        {history.items.map(row => <tr key={row.id}><th scope="row" lang="en">{row.word.word}</th><td lang="en">{row.answer || "—"}</td><td>{row.correct ? "Acerto" : row.timedOut ? "Tempo esgotado" : "Erro"}</td><td>{modeLabels[row.queue === "due_reviews" ? "review" : row.mode]}</td><td>{row.word.level}</td><td>{time(row.createdAt)}</td><td>{row.seconds} s</td></tr>)}
      </Table> : <EmptyState title="Nenhuma tentativa nesta página">Ajuste os filtros ou pratique uma palavra para iniciar seu histórico.</EmptyState>}
      <Pagination previous={offset ? pageLink(Math.max(0, offset - 20)) : undefined} next={history.nextOffset === null ? undefined : pageLink(history.nextOffset)} />
    </section>
  </>;
}
