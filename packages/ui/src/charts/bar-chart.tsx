'use client';
/**
 * Diagramme en barres groupées accessible (lot M8-11) : une barre par série et par catégorie,
 * motif + couleur, valeurs masquées (« < N ») rendues en pointillé, tableau de données
 * équivalent, navigation au clavier (flèches gauche/droite, Début/Fin) avec annonce de la
 * catégorie active (`role="status"`).
 */
import { useId, useState, type KeyboardEvent } from 'react';
import {
  ChartFrame,
  DataTable,
  Legend,
  PatternDefs,
  colorOf,
  niceScale,
  patternId,
  pointText,
  type ChartLabels,
  type ChartSeries,
} from './common.js';

/** Propriétés du diagramme en barres. */
export interface BarChartProps {
  title: string;
  description?: string;
  series: ChartSeries[];
  labels: ChartLabels;
  /** Hauteur du dessin (px). */
  height?: number;
  className?: string;
}

const W = 640;
const M = { top: 12, right: 12, bottom: 34, left: 44 };

/** Diagramme en barres groupées. */
export function BarChart({
  title,
  description,
  series,
  labels,
  height = 240,
  className,
}: BarChartProps) {
  const uid = useId().replace(/:/g, '');
  const categories = (series[0]?.points ?? []).map((p) => p.x);
  const [active, setActive] = useState(0);
  const max = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.value ?? 0)));
  const { top, ticks } = niceScale(max);
  const innerW = W - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const band = categories.length > 0 ? innerW / categories.length : innerW;
  const barW = Math.max(4, Math.min(36, (band * 0.8) / Math.max(1, series.length)));
  const y = (v: number) => M.top + innerH - (v / top) * innerH;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = categories.length - 1;
    if (e.key === 'ArrowRight') setActive((i) => Math.min(last, i + 1));
    else if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(Math.max(0, last));
    else return;
    e.preventDefault();
  };
  const current = categories[Math.min(active, Math.max(0, categories.length - 1))];
  const summary =
    current === undefined
      ? labels.unavailable
      : `${current} : ${series
          .map(
            (s) =>
              `${s.label} ${s.points[active] ? pointText(s.points[active], labels.unavailable) : labels.unavailable}`,
          )
          .join(' ; ')}`;

  return (
    <ChartFrame
      uid={uid}
      title={title}
      description={description}
      labels={labels}
      className={className}
      legend={<Legend uid={uid} series={series} label={labels.legend} kind="bar" />}
      table={<DataTable caption={title} series={series} labels={labels} categories={categories} />}
    >
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="h-auto w-full max-w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        role="group"
        tabIndex={0}
        aria-label={title}
        aria-describedby={`${uid}-hint`}
        onKeyDown={onKey}
      >
        <PatternDefs uid={uid} count={series.length} />
        {ticks.map((t) => (
          <g key={t} aria-hidden="true">
            <line
              x1={M.left}
              x2={W - M.right}
              y1={y(t)}
              y2={y(t)}
              stroke="#dcd8cd"
              strokeWidth="1"
            />
            <text x={M.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#4a5552">
              {t}
            </text>
          </g>
        ))}
        {categories.map((c, i) => (
          <g key={c} aria-hidden="true">
            {i === active ? (
              <rect
                x={M.left + i * band}
                y={M.top}
                width={band}
                height={innerH}
                fill="#dcefea"
                opacity="0.6"
              />
            ) : null}
            {series.map((s, si) => {
              const p = s.points[i];
              const x = M.left + i * band + (band - barW * series.length) / 2 + si * barW;
              if (!p || p.value === null) return null;
              const h = innerH - (y(p.value) - M.top);
              return (
                <rect
                  key={s.key}
                  data-testid="bar"
                  x={x}
                  y={y(p.value)}
                  width={barW - 2}
                  height={Math.max(1, h)}
                  fill={`url(#${patternId(uid, si)})`}
                  stroke={colorOf(si)}
                  strokeWidth="1.5"
                />
              );
            })}
            {series.map((s, si) => {
              const p = s.points[i];
              if (!p?.suppressed) return null;
              const x = M.left + i * band + (band - barW * series.length) / 2 + si * barW;
              return (
                <text
                  key={s.key}
                  x={x + barW / 2}
                  y={M.top + innerH - 4}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#16211f"
                >
                  {p.display ?? '< N'}
                </text>
              );
            })}
            <text
              x={M.left + i * band + band / 2}
              y={height - 12}
              textAnchor="middle"
              fontSize="11"
              fill="#16211f"
            >
              {c}
            </text>
          </g>
        ))}
        <line
          x1={M.left}
          x2={W - M.right}
          y1={y(0)}
          y2={y(0)}
          stroke="#7a817c"
          strokeWidth="1.5"
          aria-hidden="true"
        />
      </svg>
      <p id={`${uid}-hint`} className="mt-1 text-xs text-muted-foreground">
        {labels.keyboardHint}
      </p>
      <p role="status" aria-live="polite" className="mt-1 min-h-5 text-sm">
        {summary}
      </p>
    </ChartFrame>
  );
}
