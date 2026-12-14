type Point = { day: string; value: number | null; errors?: number; label: string };

export function LearningChart({ id, title, description, points, activity = false, ceiling }: {
  id: string; title: string; description: string; points: Point[]; activity?: boolean; ceiling?: number;
}) {
  const step = 650 / Math.max(1, points.length);
  const bar = Math.min(22, step * .72);
  const max = ceiling ?? points.reduce((highest, point) => Math.max(highest, point.value ?? 0), 1);
  const x = (i: number) => 45 + (i + .5) * step;
  const y = (value: number) => 135 - 97 * value / max;
  const line = points.map((p, i) => p.value === null ? "" :
    `${!i || points[i - 1].value === null ? "M" : "L"} ${x(i)} ${y(p.value)}`).join(" ");
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  return <figure className="gw-chart" aria-labelledby={`${id}-title`}>
    <figcaption><h3 id={`${id}-title`}>{title}</h3><p>{description}</p></figcaption>
    <div className="gw-chart-scroll" tabIndex={0} role="region" aria-label={title + " · valores na tabela de dados diários"}><svg viewBox="0 0 720 163" role="group" aria-label={title}>
      <defs><pattern id={`${id}-hatch`} patternUnits="userSpaceOnUse" width="5" height="5"><rect width="5" height="5" className="gw-chart-error" /><path d="M0 5L5 0" className="gw-chart-hatch" /></pattern></defs>
      {ticks.map(tick => <g key={tick} aria-hidden="true"><line x1="45" x2="695" y1={y(tick)} y2={y(tick)} className="gw-chart-grid" /><text x="38" y={y(tick) + 4} textAnchor="end">{tick}{ceiling === 100 ? "%" : ""}</text></g>)}
      {!activity && <path d={line} className="gw-chart-line" />}
      {points.map((p, i) => {
        const value = p.value;
        const tip = Math.min(505, Math.max(5, x(i) - 95));
        return <g key={p.day} className="gw-chart-point" role="img" aria-label={p.label}>
          <title>{p.label}</title>
          {value !== null && (activity ? <>
            <rect x={x(i) - bar / 2} width={bar} y={y(value - (p.errors ?? 0))} height={135 - y(value - (p.errors ?? 0))} className="gw-chart-correct" />
            <rect x={x(i) - bar / 2} width={bar} y={y(value)} height={y(value - (p.errors ?? 0)) - y(value)} fill={`url(#${id}-hatch)`} />
          </> : <circle cx={x(i)} cy={y(value)} r={points.length > 60 ? 1.4 : 2.7} className="gw-chart-correct" />)}
          <rect x={x(i) - step / 2} y="35" width={step} height="103" fill="transparent" />
          <g aria-hidden="true" className="gw-chart-tip"><rect x={tip} y="4" width="208" height="25" rx="4" /><text x={tip + 8} y="21">{p.label}</text></g>
        </g>;
      })}
      {[...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])].map(i => points[i] && <text key={i} aria-hidden="true" x={x(i)} y="156" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>{points[i].day.slice(5).split("-").reverse().join("/")}</text>)}
    </svg></div>
    {activity && <div className="gw-chart-legend"><span><i />Acertos</span><span><i />Erros</span> · A altura total indica as tentativas.</div>}
  </figure>;
}
