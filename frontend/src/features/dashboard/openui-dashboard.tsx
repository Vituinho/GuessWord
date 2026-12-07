"use client";

import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import { z } from "zod";
import { Badge, ButtonLink, ProgressBar } from "@/components/ui/primitives";
import { Icon } from "@/components/layout/platform-icons";

const LevelPanel = defineComponent({
  name: "LevelPanel", description: "The learner's current level and known-word coverage.",
  props: z.object({ level: z.string(), title: z.string(), known: z.number(), total: z.number(), percent: z.number(), goal: z.string(), active: z.boolean() }),
  component: ({ props: p }) => <section className="gw-feature">
    <div className="gw-feature-top"><span>Seu nível</span><Badge>{p.level}</Badge></div>
    <h2>{p.title}</h2>
    <p>{p.known} de {p.total} palavras conhecidas · {p.percent}% do catálogo</p>
    <ProgressBar label="Palavras conhecidas no nível" value={p.percent} />
    <p>{p.goal}</p>
    <ButtonLink href={p.active ? "/aprender" : "/progresso"}>{p.active ? "Continuar aprendendo" : "Ver meu progresso"} <Icon name="arrow" size={17} /></ButtonLink>
  </section>,
});

const ReviewPanel = defineComponent({
  name: "ReviewPanel", description: "The number of due reviews.",
  props: z.object({ count: z.number() }),
  component: ({ props }) => <section className="gw-panel gw-review-box">
    <Icon name="review" size={25} />
    <div><h2>Revisões pendentes</h2><p><strong>{props.count}</strong>{props.count ? "Palavras para revisar" : "Nenhuma palavra para revisar agora."}</p></div>
    <ButtonLink secondary href="/revisoes">Ver revisões <Icon name="arrow" size={17} /></ButtonLink>
  </section>,
});

const Metric = defineComponent({
  name: "Metric", description: "One labeled learning metric.",
  props: z.object({ label: z.string(), value: z.string() }),
  component: ({ props }) => <div className="gw-metric"><dt>{props.label}</dt><dd>{props.value}</dd></div>,
});

const Dashboard = defineComponent({
  name: "LearningOverview", description: "Level, reviews, and key learning metrics.",
  props: z.object({ level: LevelPanel.ref, review: ReviewPanel.ref, metrics: z.array(Metric.ref) }),
  component: ({ props, renderNode }) => <><div className="gw-workbench">{renderNode(props.level)}{renderNode(props.review)}</div>
    <dl className="gw-metrics" aria-label="Estatísticas de aprendizagem">{renderNode(props.metrics)}</dl></>,
});

const library = createLibrary({ id: "guessword-overview", root: "LearningOverview", components: [Dashboard, LevelPanel, ReviewPanel, Metric] });

export function OpenUIDashboard({ program }: { program: string }) {
  return <Renderer response={program} library={library} isStreaming={false} publishObservability={false} />;
}
