import Link from "next/link";
import { OpenUIDashboard } from "@/features/dashboard/openui-dashboard";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { requirePlatformUser } from "@/server/auth/platform-session";
import { getHistory, getProgress } from "@/server/vocabulary/library";
import { getKnownWordsRequired, nextCefrLevel } from "@/domain/vocabulary/levels";

const names = { A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper Intermediate", C1: "Advanced", C2: "Proficiency" };
const day = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const args = (...values: (string | number | boolean)[]) => values.map(value => JSON.stringify(value)).join(", ");

export default async function DashboardPage() {
  const user = await requirePlatformUser();
  const [{ currentLevel, byLevel, totals }, history] = await Promise.all([
    getProgress(user.id), getHistory(user.id, { offset: 0, limit: 4 }, "desc"),
  ]);
  const level = currentLevel && byLevel.find(item => item.level === currentLevel);
  const known = level ? level.known : totals.known;
  const total = level ? level.total : totals.total;
  const target = level ? getKnownWordsRequired(total) : null;
  const next = currentLevel && nextCefrLevel(currentLevel);
  const remaining = target === null ? 0 : Math.max(0, target - known);
  const goal = !currentLevel ? "Você concluiu todos os níveis." : target === null ? "Ainda não há palavras neste nível."
    : remaining ? `Faltam ${remaining} palavras conhecidas para ${next ? `desbloquear o ${next}` : "concluir o último nível"}.`
      : "Você atingiu a meta de conhecimento deste nível.";
  const percent = total ? Math.round(known / total * 100) : 0;
  const metrics = [
    ["Estudadas", String(totals.studied)], ["Conhecidas", String(totals.known)],
    ["Perdidas", String(totals.lost)], ["Taxa de acerto", totals.accuracy === null ? "—" : `${Math.round(totals.accuracy * 100)}%`],
  ];
  const program = [
    "root = LearningOverview(level, reviews, [m0, m1, m2, m3])",
    `level = LevelPanel(${args(currentLevel ?? "A1–C2", currentLevel ? names[currentLevel] : "Níveis concluídos", known, total, percent, goal, Boolean(currentLevel))})`,
    `reviews = ReviewPanel(${totals.pendingReviews})`,
    ...metrics.map(([label, value], index) => `m${index} = Metric(${args(label, value)})`),
  ].join("\n");

  return <>
    <div className="gw-dashboard-head"><h1>Olá, {user.name.trim().split(/\s+/)[0]}.</h1><p>Veja onde você está e continue praticando seu vocabulário.</p></div>
    <OpenUIDashboard program={program} />
    <section className="gw-panel"><div className="gw-panel-heading"><h2>Atividade recente</h2><Link href="/progresso">Ver histórico</Link></div>
      {history.items.length ? <ul className="gw-list">{history.items.map(attempt => <li className="gw-row" key={attempt.id}><strong lang="en">{attempt.word.word}</strong><Badge>{attempt.correct ? "Acerto" : attempt.timedOut ? "Tempo esgotado" : "Erro"}</Badge><time dateTime={attempt.createdAt.toISOString()}>{day.format(attempt.createdAt)}</time></li>)}</ul>
        : <EmptyState title="Seu histórico começa aqui">As palavras que você praticar vão aparecer nesta área.</EmptyState>}
    </section>
  </>;
}
