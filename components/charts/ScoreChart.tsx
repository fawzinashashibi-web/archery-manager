import type { ScorePoint } from "@/lib/domain/views";

export function ScoreChart({
  id,
  points,
  average,
  caption,
}: {
  id: string;
  points: ScorePoint[];
  average?: number;
  caption: string;
}) {
  if (points.length === 0) {
    return <p className="text-sm text-muted">Pas encore de score enregistré.</p>;
  }

  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const min = Math.floor((low - 8) / 10) * 10;
  const max = Math.max(min + 20, Math.ceil((high + 8) / 10) * 10);
  const ticks: number[] = [];
  for (let tick = min; tick <= max; tick += 20) {
    ticks.push(tick);
  }

  const width = 640;
  const height = 228;
  const pad = { top: 14, right: 8, bottom: 28, left: 36 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const span = max - min || 1;

  const xOf = (index: number) =>
    points.length === 1 ? pad.left + innerWidth / 2 : pad.left + (index / (points.length - 1)) * innerWidth;
  const yOf = (value: number) => pad.top + (1 - (value - min) / span) * innerHeight;

  const line = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xOf(index).toFixed(1)} ${yOf(point.value).toFixed(1)}`)
    .join(" ");
  const baseline = pad.top + innerHeight;
  const area = `${line} L ${xOf(points.length - 1).toFixed(1)} ${baseline} L ${xOf(0).toFixed(1)} ${baseline} Z`;
  const titleId = `${id}-title`;

  return (
    <figure>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{caption}</title>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yOf(tick)}
              y2={yOf(tick)}
              stroke="#e5ddd0"
              strokeWidth="1"
            />
            <text x={pad.left - 8} y={yOf(tick) + 4} textAnchor="end" fill="#5e675f" fontSize="11">
              {tick}
            </text>
          </g>
        ))}
        {average !== undefined ? (
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={yOf(average)}
            y2={yOf(average)}
            stroke="#6f5424"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        ) : null}
        <path d={area} fill="#163528" opacity="0.08" />
        <path d={line} fill="none" stroke="#163528" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <circle
            key={`${point.label}-${index}`}
            cx={xOf(index)}
            cy={yOf(point.value)}
            r={index === points.length - 1 ? 4 : 3}
            fill={index === points.length - 1 ? "#163528" : "#fffcf8"}
            stroke="#163528"
            strokeWidth="2"
          />
        ))}
        {points.map((point, index) =>
          index % 2 === 0 ? (
            <text
              key={`label-${point.label}-${index}`}
              x={xOf(index)}
              y={height - 6}
              textAnchor="middle"
              fill="#5e675f"
              fontSize="11"
            >
              {point.label}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 bg-forest" />
          Score
        </span>
        {average !== undefined ? (
          <span className="inline-flex items-center gap-2">
            <span className="w-4 border-t border-dashed border-gold" />
            Moyenne {average}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
