'use client';
/**
 * Courbes accessibles (lot M8-11) : une ligne par série avec tirets et marqueur distincts (en
 * plus de la couleur), points manquants (`null`) en rupture de ligne, valeurs masquées (« < N »)
 * en marqueur creux, tableau de données équivalent, navigation au clavier.
 */
import { useId, useState, type KeyboardEvent } from 'react';
import {
  ChartFrame,
  DataTable,
  Legend,
  Marker,
  SERIES_DASHES,
  SERIES_MARKERS,
  colorOf,
  niceScale,
  pointText,
  type ChartLabels,
  type ChartSeries,
} from './common.js';

/** Propriétés du graphique en courbes. */
export interface LineChartProps {
  title: string;
  description?: string;
  series: ChartSeries[];
  labels: ChartLabels;
  height?: number;
  className?: string;
}

const W = 640;
const M = { top: 12, right: 34, bottom: 34, left: 52 };

/** Graphique en courbes. */
export function LineChart({
  title,
  description,
  series,
  labels,
  height = 240,
  className,
}: LineChartProps) {
  const uid = useId().replace(/:/g, '');
  const categories = (series[0]?.points ?? []).map((p) => p.x);
  const [active, setActive] = useState(0);
  const max = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.value ?? 0)));
  const { top, ticks } = niceScale(max);
  const innerW = W - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const step = categories.length > 1 ? innerW / (categories.length - 1) : 0;
  const x = (i: number) => M.left + (categories.length > 1 ? i * step : innerW / 2);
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

  /** Segments continus d'une série (rupture sur les valeurs manquantes ou masquées). */
  const segments = (s: ChartSeries): string[] => {
    const out: string[] = [];
    let cur = '';
    s.points.forEach((p, i) => {
      if (p.value === null || p.suppressed) {
        if (cur) out.push(cur);
        cur = '';
      } else {
        cur += `${cur ? 'L' : 'M'}${x(i)} ${y(p.value)}`;
      }
    });
    if (cur) out.push(cur);
    return out;
  };

  return (
    <ChartFrame
      uid={uid}
      title={title}
      description={description}
      labels={labels}
      className={className}
      legend={<Legend uid={uid} series={series} label={labels.legend} kind="line" />}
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
              <line
                x1={x(i)}
                x2={x(i)}
                y1={M.top}
                y2={M.top + innerH}
                stroke="#0e5c55"
                strokeDasharray="3 3"
              />
            ) : null}
            <text x={x(i)} y={height - 12} textAnchor="middle" fontSize="11" fill="#16211f">
              {c}
            </text>
          </g>
        ))}
        {series.map((s, si) => (
          <g key={s.key} aria-hidden="true">
            {segments(s).map((d) => (
              <path
                key={d}
                data-testid="line"
                d={d}
                fill="none"
                stroke={colorOf(si)}
                strokeWidth="2.5"
                strokeDasharray={SERIES_DASHES[si % SERIES_DASHES.length] ?? ''}
              />
            ))}
            {s.points.map((p, i) =>
              p.value === null && !p.suppressed ? null : (
                <Marker
                  key={`${s.key}-${p.x}`}
                  shape={SERIES_MARKERS[si % SERIES_MARKERS.length] ?? 'circle'}
                  x={x(i)}
                  y={p.suppressed ? M.top + innerH - 8 : y(p.value ?? 0)}
                  color={colorOf(si)}
                  hollow={p.suppressed}
                />
              ),
            )}
          </g>
        ))}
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
