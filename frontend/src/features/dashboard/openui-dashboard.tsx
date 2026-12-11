"use client";

import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import { z } from "zod";
import { Badge, ButtonLink, ProgressBar } from "@/components/ui/primitives";
import { Icon } from "@/components/layout/platform-icons";

const LevelPanel = defineComponent({
  name: "LevelPanel", description: "The learner's current level and known-word coverage.",
  props: z.object({ level: z.string(), title: z.string(), known: z.number(), total: z.number(), percent: z.number(), goal: z.string(), active: z.boolean(), firstVisit: z.boolean() }),
  component: ({ props: p }) => <section className="gw-feature gw-level"><div>
    <div className="gw-feature-top"><Badge>{p.level}</Badge><span>{p.active ? "Nível atual" : "Seu progresso"}</span></div>
    <h2 lang={p.active ? "en" : undefined}>{p.title}</h2>
    <p>{p.known} de {p.total} palavras conhecidas · {p.percent}%</p>
    <ProgressBar label="Palavras conhecidas no nível" value={p.percent} />
    <p>{p.goal}</p>
    <ButtonLink href={p.active ? "/aprender" : "/progresso"}>{!p.active ? "Ver meu progresso" : p.firstVisit ? "Começar a estudar" : "Continuar aprendendo"} <Icon name="arrow" size={17} /></ButtonLink>
  </div></section>,
});

const ReviewPanel = defineComponent({
  name: "ReviewPanel", description: "The number of due reviews.",
  props: z.object({ count: z.number() }),
  component: ({ props }) => <section className="gw-panel gw-review-box" data-clear={!props.count}>
    <span className="gw-icon-tile"><Icon name={props.count ? "review" : "check"} size={24} /></span>
    <div>
      <h2>Revisões pendentes</h2>
      <p>{props.count ? <><strong>{props.count}</strong>{props.count === 1 ? "palavra para revisar" : "palavras para revisar"}</> : "Tudo em dia por enquanto."}</p>
    </div>
    <ButtonLink secondary href={props.count ? "/aprender?fila=revisao" : "/revisoes"}>{props.count ? "Iniciar revisão" : "Ver revisões"} <Icon name="arrow" size={17} /></ButtonLink>
  </section>,
});

const Metric = defineComponent({
  name: "Metric", description: "One labeled learning metric.",
  props: z.object({ label: z.string(), value: z.string(), icon: z.enum(["book", "check", "review", "target"]) }),
  component: ({ props }) => <div className="gw-metric"><dt><span className="gw-icon-tile"><Icon name={props.icon} /></span>{props.label}</dt><dd>{props.value}</dd></div>,
});

const Dashboard = defineComponent({
  name: "LearningOverview", description: "Level, reviews, and key learning metrics.",
  props: z.object({ level: LevelPanel.ref, review: ReviewPanel.ref, metrics: z.array(Metric.ref) }),
  component: ({ props, renderNode }) => <><div className="gw-workbench">{renderNode(props.level)}{renderNode(props.review)}</div>
    <dl className="gw-metrics gw-overview" aria-label="Estatísticas de aprendizagem">{renderNode(props.metrics)}</dl></>,
});

const library = createLibrary({ id: "guessword-overview", root: "LearningOverview", components: [Dashboard, LevelPanel, ReviewPanel, Metric] });

export function OpenUIDashboard({ program }: { program: string }) {
  return <Renderer response={program} library={library} isStreaming={false} publishObservability={false} />;
}
