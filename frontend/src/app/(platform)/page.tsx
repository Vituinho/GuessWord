import { PracticeWeek } from "@/features/dashboard/practice-week";
import { getPracticeWeek, getStreak } from "@/server/learning/analytics";
import Link from "next/link";
import { LegacyNotice } from "@/features/legacy/legacy-import";
import { RecoveryNotice } from "@/features/auth/recovery-codes";
import { getRecoveryCodes } from "@/server/account/recovery-codes";
import { OpenUIDashboard } from "@/features/dashboard/openui-dashboard";
import { EfSetCard } from "@/features/dashboard/ef-set-card";
import { Badge, EmptyState, Table } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getHistory, getProgress } from "@/server/vocabulary/library";
import { getLists } from "@/server/vocabulary/lists";
import { getKnownWordsRequired, nextCefrLevel } from "@/domain/vocabulary/levels";

const names = { A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper Intermediate", C1: "Advanced", C2: "Proficiency" };
const day = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const args = (...values: (string | number | boolean)[]) => values.map(value => JSON.stringify(value)).join(", ");

export default async function DashboardPage() {
  const user = await requirePlatformUser();
  const [{ currentLevel, byLevel, totals }, history, lists, week, streak, recovery] = await Promise.all([
    getProgress(user.id), getHistory(user.id, { offset: 0, limit: 4 }, "desc"),
    getLists(user.id, { offset: 0, limit: 3 }), getPracticeWeek(user.id), getStreak(user.id),
    getRecoveryCodes(user.id),
  ]);
  const level = currentLevel && byLevel.find(item => item.level === currentLevel);
  const known = level ? level.known : totals.known;
  const total = level ? level.total : totals.total;
  const target = level ? getKnownWordsRequired(total) : null;
  const next = currentLevel && nextCefrLevel(currentLevel);
  const remaining = target === null ? 0 : Math.max(0, target - known);
  const goal = !currentLevel ? "Você concluiu todos os níveis." : target === null ? "Ainda não há palavras neste nível."
    : remaining ? `${remaining === 1 ? "Falta 1 palavra" : `Faltam ${remaining} palavras`} para ${next ? `desbloquear o ${next}` : "concluir o último nível"}.`
      : "Você atingiu a meta de conhecimento deste nível.";
  const percent = total ? Math.round(known / total * 100) : 0;
  const metrics = [
    ["Estudadas", String(totals.studied), "book"], ["Conhecidas", String(totals.known), "check"],
    ["Perdidas", String(totals.lost), "review"], ["Taxa de acerto", totals.accuracy === null ? "—" : `${Math.round(totals.accuracy * 100)}%`, "target"],
  ];
  const program = [
    "root = LearningOverview(level, reviews, [m0, m1, m2, m3])",
    `level = LevelPanel(${args(currentLevel ?? "A1–C2", currentLevel ? names[currentLevel] : "Níveis concluídos", known, total, percent, goal, Boolean(currentLevel), totals.attempts === 0)})`,
    `reviews = ReviewPanel(${totals.pendingReviews})`,
    ...metrics.map(([label, value, icon], index) => `m${index} = Metric(${args(label, value, icon)})`),
  ].join("\n");

  return <>
    <div className="gw-dashboard-head"><h1>Olá, {user.name.trim().split(/\s+/)[0]}.</h1><p>{totals.attempts ? "Continue de onde parou ou revise as palavras que já estudou." : "Comece com um desafio para aprender sua primeira palavra."}</p></div>
    <RecoveryNotice remaining={recovery.remaining} />
    <LegacyNotice signedIn />
    <OpenUIDashboard program={program} />
    <PracticeWeek days={week} streak={streak} goal={user.dailyGoal ?? 0} />
    <div className="gw-dashboard-grid">
      <section className="gw-panel" aria-labelledby="dashboard-progress">
        <div className="gw-panel-heading"><h2 id="dashboard-progress">Progresso geral</h2><Link href="/progresso">Ver análise</Link></div>
        <dl className="gw-list">
          <div className="gw-row"><dt>Vocabulário conhecido</dt><dd>{totals.known} de {totals.total}</dd></div>
          <div className="gw-row"><dt>Em aprendizagem</dt><dd>{totals.studied - totals.known}</dd></div>
          <div className="gw-row"><dt>Exercícios concluídos</dt><dd>{totals.attempts}</dd></div>
          <div className="gw-row"><dt>Acertos</dt><dd>{totals.correct}</dd></div>
          <div className="gw-row"><dt>Erros</dt><dd>{totals.attempts - totals.correct}</dd></div>
        </dl>
        <details className="gw-chart-data">
          <summary>Progresso por nível</summary>
          <Table headers={["Nível", "Conhecidas", "Situação"]}>
            {byLevel.map(item => <tr key={item.level}>
              <th scope="row">{item.level}</th><td>{item.known} de {item.total}</td>
              <td>{item.completed ? "Concluído" : item.level === currentLevel ? "Atual" : "A desbloquear"}</td>
            </tr>)}
          </Table>
        </details>
      </section>
      <div>
        <section className="gw-panel" aria-labelledby="dashboard-lists">
          <div className="gw-panel-heading"><h2 id="dashboard-lists">Minhas listas</h2><Link href="/listas">Gerenciar listas</Link></div>
          {lists.items.length ? <ul className="gw-list">{lists.items.map(list => <li className="gw-row" key={list.id}>
            <Link href={`/listas?id=${list.id}`} className="gw-text-link">{list.name}</Link>
            <span>{list.progress.known} de {list.progress.words} conhecidas</span>
          </li>)}</ul> : <EmptyState title="Você ainda não tem listas">Organize palavras por tema para encontrá-las depois.</EmptyState>}
        </section>
        <section className="gw-panel"><div className="gw-panel-heading"><h2>Atividade recente</h2><Link href="/progresso#historico">Ver histórico</Link></div>
          {history.items.length ? <ul className="gw-list">{history.items.map(attempt => <li className="gw-row" key={attempt.id}><Link href={`/vocabulario?palavra=${attempt.word.id}`} className="gw-text-link" lang="en">{attempt.word.word}</Link><Badge>{attempt.correct ? "Acerto" : attempt.timedOut ? "Tempo esgotado" : "Erro"}</Badge><time dateTime={attempt.createdAt.toISOString()}>{day.format(attempt.createdAt)}</time></li>)}</ul>
            : <EmptyState title="Seu histórico começa aqui">Depois de cada desafio, consulte a palavra e o resultado aqui.</EmptyState>}
        </section>
      </div>
    </div>
    <EfSetCard />
  </>;
}
