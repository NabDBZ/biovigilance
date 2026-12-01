'use client';
/**
 * Diagramme de Gantt accessible (lot M8-11) : barres de début à fin, fin prévue (plan de
 * référence) en repère, état par **motif** en plus de la couleur, tableau de données
 * équivalent, navigation au clavier (flèches haut/bas).
 */
import { useId, useState, type KeyboardEvent } from 'react';
import { ChartFrame, PatternDefs, colorOf, patternId, type ChartLabels } from './common.js';

/** Tâche du Gantt (dates civiles `AAAA-MM-JJ`). */
export interface GanttTask {
  key: string;
  label: string;
  start: string;
  end: string;
  /** Fin prévue au plan de référence (repère). */
  baselineEnd?: string | undefined;
  /** Indice d'état (0 : à venir, 1 : en cours, 2 : terminée, 3 : en retard) : couleur et motif. */
  state: 0 | 1 | 2 | 3;
  /** Libellé de l'état (affiché dans le tableau et l'annonce). */
  stateLabel: string;
}

/** Propriétés du Gantt. */
export interface GanttChartProps {
  title: string;
  description?: string;
  tasks: GanttTask[];
  labels: ChartLabels & {
    start: string;
    end: string;
    baselineEnd: string;
    state: string;
    task: string;
  };
  className?: string;
}

const W = 640;
const ROW = 28;
const M = { top: 10, right: 12, bottom: 26, left: 150 };
const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Diagramme de Gantt. */
export function GanttChart({ title, description, tasks, labels, className }: GanttChartProps) {
  const uid = useId().replace(/:/g, '');
  const [active, setActive] = useState(0);
  const height = M.top + M.bottom + Math.max(1, tasks.length) * ROW;
  const starts = tasks.map((t) => ms(t.start));
  const ends = tasks.flatMap((t) => [ms(t.end), ...(t.baselineEnd ? [ms(t.baselineEnd)] : [])]);
  const min = Math.min(...starts, ...(ends.length ? ends : [0]));
  const max = Math.max(...ends, ...(starts.length ? starts : [1]), min + DAY);
  const innerW = W - M.left - M.right;
  const x = (d: string) => M.left + ((ms(d) - min) / (max - min)) * innerW;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = tasks.length - 1;
    if (e.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(Math.max(0, last));
    else return;
    e.preventDefault();
  };
  const cur = tasks[Math.min(active, Math.max(0, tasks.length - 1))];
  const summary = cur
    ? `${cur.label} : ${cur.start} → ${cur.end} (${cur.stateLabel})`
    : labels.unavailable;

  return (
    <ChartFrame
      uid={uid}
      title={title}
      description={description}
      labels={labels}
      className={className}
      legend={
        <ul aria-label={labels.legend} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[...new Set(tasks.map((t) => `${t.state}|${t.stateLabel}`))].sort().map((k) => {
            const [state, label] = k.split('|');
            const i = Number(state);
            return (
              <li key={k} className="flex items-center gap-1.5">
                <svg width="28" height="14" aria-hidden="true" focusable="false">
                  <PatternDefs uid={`${uid}-l${i}`} count={i + 1} />
                  <rect
                    x="1"
                    y="1"
                    width="26"
                    height="12"
                    fill={`url(#${patternId(`${uid}-l${i}`, i)})`}
                    stroke={colorOf(i)}
                    strokeWidth="1.5"
                  />
                </svg>
                <span>{label}</span>
              </li>
            );
          })}
        </ul>
      }
      table={
        <table className="w-full border-collapse text-sm">
          <caption className="mt-2 text-left text-sm text-muted-foreground">{title}</caption>
          <thead className="border-b border-border-strong">
            <tr>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                {labels.task}
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                {labels.start}
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                {labels.end}
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                {labels.baselineEnd}
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                {labels.state}
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.key} className="border-b border-border">
                <th scope="row" className="px-2 py-1 text-left font-normal">
                  {t.label}
                </th>
                <td className="px-2 py-1 tabular-nums">{t.start}</td>
                <td className="px-2 py-1 tabular-nums">{t.end}</td>
                <td className="px-2 py-1 tabular-nums">{t.baselineEnd ?? labels.unavailable}</td>
                <td className="px-2 py-1">{t.stateLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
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
        <PatternDefs uid={uid} count={4} />
        {tasks.map((t, i) => {
          const top = M.top + i * ROW;
          const x1 = x(t.start);
          const x2 = Math.max(x1 + 3, x(t.end));
          return (
            <g key={t.key} aria-hidden="true">
              {i === active ? (
                <rect x="0" y={top} width={W} height={ROW} fill="#dbeafe" opacity="0.6" />
              ) : null}
              <text
                x={M.left - 8}
                y={top + ROW / 2 + 4}
                textAnchor="end"
                fontSize="11"
                fill="#0f172a"
              >
                {t.label.length > 24 ? `${t.label.slice(0, 23)}…` : t.label}
              </text>
              <rect
                data-testid="gantt-bar"
                x={x1}
                y={top + 6}
                width={x2 - x1}
                height={ROW - 12}
                fill={`url(#${patternId(uid, t.state)})`}
                stroke={colorOf(t.state)}
                strokeWidth="1.5"
              />
              {t.baselineEnd ? (
                <path
                  d={`M${x(t.baselineEnd)} ${top + 3} V${top + ROW - 3}`}
                  stroke="#0f172a"
                  strokeWidth="2.5"
                />
              ) : null}
            </g>
          );
        })}
        <line
          x1={M.left}
          x2={W - M.right}
          y1={height - M.bottom + 2}
          y2={height - M.bottom + 2}
          stroke="#64748b"
          aria-hidden="true"
        />
        <text x={M.left} y={height - 8} fontSize="11" fill="#475569" aria-hidden="true">
          {new Date(min).toISOString().slice(0, 10)}
        </text>
        <text
          x={W - M.right}
          y={height - 8}
          textAnchor="end"
          fontSize="11"
          fill="#475569"
          aria-hidden="true"
        >
          {new Date(max).toISOString().slice(0, 10)}
        </text>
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
