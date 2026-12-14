"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ProgressBar } from "@/components/ui/primitives";

export const goals = [5, 10, 15, 20];
export const goalKey = (id: string) => "guessword:daily:" + id;

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}

export function useGoal(id: string) {
  return useSyncExternalStore(subscribe, () => {
    try {
      const value = Number(localStorage.getItem(goalKey(id)));
      return goals.includes(value) ? value : 0;
    } catch { return 0; }
  }, () => 0);
}

type Day = { day: string; attempts: number };
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

export function PracticeWeek({ days, userId }: { days: Day[]; userId: string }) {
  const goal = useGoal(userId);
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
      <ol aria-label="Exercícios por dia, horário de Brasília">
        {days.map(({ day, attempts }, i) => <li key={day} data-active={attempts > 0}>
          <time dateTime={day}>{i === 6 ? "Hoje" : weekday.format(new Date(day))}</time>
          <strong>{attempts}</strong>
        </li>)}
      </ol>
    </div>
  </section>;
}
