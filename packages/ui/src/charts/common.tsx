/**
 * Éléments communs des graphiques accessibles de BioVigil (lot M8-11, WCAG 2.1 AA) :
 * palette à contraste suffisant (≥ 3:1 sur fond clair), **motifs en plus des couleurs**
 * (rayures, points, quadrillage…), échelles, tableau de données équivalent et mise en cadre
 * (`<figure>` avec titre, description et tableau). Aucun graphique n'est la seule voie d'accès aux
 * valeurs : le tableau équivalent est toujours rendu.
 */
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

/** Point d'une série : `value` `null` = non disponible ; `suppressed` = petit nombre masqué. */
export interface ChartPoint {
  /** Libellé de l'axe (intervalle, catégorie). */
  x: string;
  value: number | null;
  /** Texte affiché à la place de la valeur (`« < 5 »`). */
  display?: string | undefined;
  suppressed?: boolean | undefined;
}

/** Série nommée. */
export interface ChartSeries {
  key: string;
  label: string;
  points: ChartPoint[];
}

/** Libellés (fournis par l'appelant : aucun texte en dur, i18n). */
export interface ChartLabels {
  /** Titre du tableau de données équivalent. */
  dataTable: string;
  /** Valeur non disponible. */
  unavailable: string;
  /** Légende des séries. */
  legend: string;
  /** Consigne de navigation au clavier. */
  keyboardHint: string;
  /** En-tête de la colonne des catégories du tableau. */
  category: string;
}

/** Couleurs de séries (contraste ≥ 3:1 sur #fff ; ≥ 4,5:1 pour le texte). */
export const SERIES_COLORS = [
  '#1d4ed8',
  '#166534',
  '#92400e',
  '#b91c1c',
  '#6d28d9',
  '#0f766e',
] as const;

/** Motifs de remplissage associés (en plus de la couleur). */
export const SERIES_PATTERNS = [
  'solid',
  'stripes',
  'dots',
  'cross',
  'horizontal',
  'vertical',
] as const;
export type SeriesPattern = (typeof SERIES_PATTERNS)[number];

/** Tirets de ligne associés (en plus de la couleur). */
export const SERIES_DASHES = ['', '6 3', '2 3', '8 3 2 3', '1 4', '10 4'] as const;

/** Formes de marqueurs. */
export const SERIES_MARKERS = ['circle', 'square', 'triangle', 'diamond', 'cross', 'star'] as const;

/** Couleur d'une série. */
export const colorOf = (i: number): string => SERIES_COLORS[i % SERIES_COLORS.length] ?? '#1d4ed8';
/** Motif d'une série. */
export const patternOf = (i: number): SeriesPattern =>
  SERIES_PATTERNS[i % SERIES_PATTERNS.length] ?? 'solid';

/** Identifiant de motif SVG. */
export const patternId = (uid: string, i: number) => `${uid}-pat-${i % SERIES_PATTERNS.length}`;

/** Définitions SVG des motifs (une par série). */
export function PatternDefs({ uid, count }: { uid: string; count: number }) {
  return (
    <defs>
      {Array.from({ length: Math.min(count, SERIES_PATTERNS.length) }, (_, i) => {
        const c = colorOf(i);
        const kind = patternOf(i);
        return (
          <pattern
            key={kind}
            id={patternId(uid, i)}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
          >
            <rect width="8" height="8" fill="#ffffff" />
            {kind === 'solid' && <rect width="8" height="8" fill={c} />}
            {kind === 'stripes' && (
              <path d="M-2 2 L2 -2 M0 8 L8 0 M6 10 L10 6" stroke={c} strokeWidth="2.5" />
            )}
            {kind === 'dots' && <circle cx="4" cy="4" r="2.2" fill={c} />}
            {kind === 'cross' && <path d="M0 0 L8 8 M8 0 L0 8" stroke={c} strokeWidth="1.6" />}
            {kind === 'horizontal' && <path d="M0 2 H8 M0 6 H8" stroke={c} strokeWidth="2" />}
            {kind === 'vertical' && <path d="M2 0 V8 M6 0 V8" stroke={c} strokeWidth="2" />}
          </pattern>
        );
      })}
    </defs>
  );
}

/** Marqueur de série (forme distincte par série). */
export function Marker({
  shape,
  x,
  y,
  size = 5,
  color,
  hollow,
}: {
  shape: (typeof SERIES_MARKERS)[number];
  x: number;
  y: number;
  size?: number;
  color: string;
  hollow?: boolean | undefined;
}) {
  const fill = hollow ? '#ffffff' : color;
  const common = { fill, stroke: color, strokeWidth: 2 } as const;
  switch (shape) {
    case 'square':
      return <rect x={x - size} y={y - size} width={size * 2} height={size * 2} {...common} />;
    case 'triangle':
      return (
        <polygon
          points={`${x},${y - size - 1} ${x - size - 1},${y + size} ${x + size + 1},${y + size}`}
          {...common}
        />
      );
    case 'diamond':
      return (
        <polygon
          points={`${x},${y - size - 1} ${x + size + 1},${y} ${x},${y + size + 1} ${x - size - 1},${y}`}
          {...common}
        />
      );
    case 'cross':
      return (
        <path
          d={`M${x - size} ${y - size} L${x + size} ${y + size} M${x + size} ${y - size} L${x - size} ${y + size}`}
          stroke={color}
          strokeWidth={2.5}
          fill="none"
        />
      );
    case 'star':
      return (
        <path
          d={`M${x} ${y - size - 1} L${x} ${y + size + 1} M${x - size - 1} ${y} L${x + size + 1} ${y} M${x - size} ${y - size} L${x + size} ${y + size} M${x + size} ${y - size} L${x - size} ${y + size}`}
          stroke={color}
          strokeWidth={1.8}
          fill="none"
        />
      );
    default:
      return <circle cx={x} cy={y} r={size} {...common} />;
  }
}

/** Valeurs « agréables » d'axe : de 0 à `max` en 4 à 6 graduations. */
export function niceScale(max: number): { top: number; ticks: number[] } {
  if (!Number.isFinite(max) || max <= 0) return { top: 1, ticks: [0, 1] };
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const unit = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((u) => u >= rough) ?? 10 * pow;
  const top = Math.ceil(max / unit) * unit;
  const ticks: number[] = [];
  for (let v = 0; v <= top + unit / 1000; v += unit) ticks.push(Math.round(v * 1e6) / 1e6);
  return { top, ticks };
}

/** Format compact d'une valeur d'axe ou d'infobulle. */
export function formatValue(v: number | null, p?: ChartPoint, unavailable = '—'): string {
  if (p?.suppressed) return p.display ?? '< N';
  if (v === null) return unavailable;
  return new Intl.NumberFormat('en-CA', { maximumFractionDigits: 3 }).format(v);
}

/** Valeur lisible d'un point (texte de tableau et d'étiquette ARIA). */
export const pointText = (p: ChartPoint, unavailable: string) =>
  formatValue(p.value, p, unavailable);

/** Tableau de données équivalent (en-têtes de colonnes et de lignes). */
export function DataTable({
  caption,
  series,
  labels,
  categories,
}: {
  caption: string;
  series: ChartSeries[];
  labels: ChartLabels;
  categories: string[];
}) {
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="mt-2 text-left text-sm text-muted-foreground">{caption}</caption>
      <thead className="border-b border-border-strong">
        <tr>
          <th scope="col" className="px-2 py-1 text-left font-medium">
            {labels.category}
          </th>
          {series.map((s) => (
            <th key={s.key} scope="col" className="px-2 py-1 text-right font-medium">
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {categories.map((c, i) => (
          <tr key={c} className="border-b border-border">
            <th scope="row" className="px-2 py-1 text-left font-normal">
              {c}
            </th>
            {series.map((s) => {
              const pt = s.points[i];
              return (
                <td key={s.key} className="px-2 py-1 text-right tabular-nums">
                  {pt ? pointText(pt, labels.unavailable) : labels.unavailable}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Légende : couleur, motif et forme pour chaque série (jamais la couleur seule). */
export function Legend({
  uid,
  series,
  label,
  kind,
}: {
  uid: string;
  series: ChartSeries[];
  label: string;
  kind: 'bar' | 'line';
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {series.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <svg width="28" height="14" aria-hidden="true" focusable="false">
            {kind === 'bar' ? (
              <>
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
              </>
            ) : (
              <>
                <line
                  x1="1"
                  x2="27"
                  y1="7"
                  y2="7"
                  stroke={colorOf(i)}
                  strokeWidth="2.5"
                  strokeDasharray={SERIES_DASHES[i % SERIES_DASHES.length] ?? ''}
                />
                <Marker
                  shape={SERIES_MARKERS[i % SERIES_MARKERS.length] ?? 'circle'}
                  x={14}
                  y={7}
                  size={4}
                  color={colorOf(i)}
                />
              </>
            )}
          </svg>
          <span>{s.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Cadre commun : figure, titre, description, graphique, légende et tableau équivalent. */
export function ChartFrame({
  uid,
  title,
  description,
  children,
  legend,
  table,
  labels,
  className,
}: {
  uid: string;
  title: string;
  description?: string | undefined;
  children: ReactNode;
  legend?: ReactNode;
  table: ReactNode;
  labels: ChartLabels;
  className?: string | undefined;
}) {
  return (
    <figure
      className={cn('rounded-md border border-border bg-surface p-3', className)}
      aria-labelledby={`${uid}-title`}
    >
      <figcaption id={`${uid}-title`} className="mb-2 text-sm font-semibold">
        {title}
        {description ? (
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
            {description}
          </span>
        ) : null}
      </figcaption>
      {children}
      {legend}
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
          {labels.dataTable}
        </summary>
        <div className="mt-1 overflow-x-auto">{table}</div>
      </details>
    </figure>
  );
}
