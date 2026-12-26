import Link from "next/link";
import { ProgressBar } from "@/components/ui/primitives";

type Day = { day: string; attempts: number };
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

const inDays = (count: number) => count === 1 ? "1 dia" : `${count} dias`;

export function PracticeWeek({ days, goal, streak }: { days: Day[]; goal: number; streak: { current: number; best: number } }) {
  const today = days.at(-1)?.attempts ?? 0;
  const active = days.filter(day => day.attempts > 0).length;
  return <section className="gw-panel gw-week" aria-labelledby="practice-title">
    <div>
      <h2 id="practice-title">Prática de hoje</h2>
      <p><strong>{today}{goal > 0 && " de " + goal}</strong> {today === 1 && !goal ? "exercício" : "exercícios"}{goal > 0 && today >= goal && " · Meta atingida"}</p>
      {goal > 0 && <ProgressBar label="Meta diária" value={Math.min(100, 100 * today / goal)} />}
      <Link href="/configuracoes#meta" className="gw-text-link">{goal ? "Ajustar meta" : "Definir meta diária"}</Link>
    </div>
    <div>
      <p>{active === 1 ? "1 dia de prática" : active + " dias de prática"} nos últimos 7 dias</p>
      {streak.best > 0 && <p>Sequência atual: <strong>{inDays(streak.current)}</strong> · Melhor: {inDays(streak.best)}</p>}
      <ol aria-label="Exercícios por dia, horário de Brasília">
        {days.map(({ day, attempts }, i) => <li key={day} data-active={attempts > 0}>
          <time dateTime={day}>{i === 6 ? "Hoje" : weekday.format(new Date(day))}</time>
          <strong>{attempts}</strong>
        </li>)}
      </ol>
    </div>
  </section>;
}
