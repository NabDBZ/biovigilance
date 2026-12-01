// M8-11 : graphiques accessibles (barres, courbes, Gantt, infobulle) — structure, contraste, motifs.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BarChart,
  DefinitionTooltip,
  GanttChart,
  LineChart,
  niceScale,
  SERIES_COLORS,
  SERIES_DASHES,
  SERIES_MARKERS,
  SERIES_PATTERNS,
  type ChartSeries,
} from '../src/index.js';

const labels = {
  dataTable: 'Tableau de données',
  unavailable: 'non disponible',
  legend: 'Légende',
  keyboardHint: 'Flèches gauche et droite : changer d’intervalle',
  category: 'Intervalle',
};

const series: ChartSeries[] = [
  {
    key: 'serious',
    label: 'Graves',
    points: [
      { x: '2027-01', value: 3 },
      { x: '2027-02', value: 8 },
    ],
  },
  {
    key: 'non_serious',
    label: 'Non graves',
    points: [
      { x: '2027-01', value: null },
      { x: '2027-02', value: null, suppressed: true, display: '< 5' },
    ],
  },
];

const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('palette et motifs (WCAG 2.1 AA)', () => {
  it('chaque couleur de série a un contraste ≥ 4,5:1 sur fond blanc (≥ 3:1 exigé pour les graphiques)', () => {
    for (const c of SERIES_COLORS) expect(contrast(c, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('couleurs, motifs, tirets et marqueurs distincts (jamais la couleur seule)', () => {
    expect(new Set(SERIES_COLORS).size).toBe(SERIES_COLORS.length);
    expect(new Set(SERIES_PATTERNS).size).toBe(SERIES_PATTERNS.length);
    expect(new Set(SERIES_DASHES).size).toBe(SERIES_DASHES.length);
    expect(new Set(SERIES_MARKERS).size).toBe(SERIES_MARKERS.length);
  });

  it('échelle d’axe : graduations rondes à partir de 0', () => {
    expect(niceScale(0)).toEqual({ top: 1, ticks: [0, 1] });
    const s = niceScale(8);
    expect(s.ticks[0]).toBe(0);
    expect(s.top).toBeGreaterThanOrEqual(8);
    expect(niceScale(1234).top).toBeGreaterThanOrEqual(1234);
  });
});

describe('BarChart', () => {
  const html = renderToStaticMarkup(
    <BarChart title="Cas par gravité" series={series} labels={labels} />,
  );

  it('figure titrée, graphique focalisable avec consigne clavier, annonce « status »', () => {
    expect(html).toContain('<figure');
    expect(html).toContain('aria-labelledby');
    expect(html).toContain('role="group"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-describedby');
    expect(html).toContain('Flèches gauche et droite');
    expect(html).toContain('role="status"');
    expect(html).toContain('2027-01 : Graves 3 ; Non graves non disponible');
  });

  it('motifs SVG en plus des couleurs ; une barre par valeur disponible', () => {
    expect(html).toContain('<pattern');
    expect(html).toContain('fill="url(#');
    expect((html.match(/data-testid="bar"/g) ?? []).length).toBe(2);
  });

  it('tableau de données équivalent avec en-têtes de portée et valeur masquée « < 5 »', () => {
    expect(html).toContain('Tableau de données');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(html).toContain('&lt; 5');
    expect(html).toContain('non disponible');
  });
});

describe('LineChart', () => {
  const html = renderToStaticMarkup(<LineChart title="Tendance" series={series} labels={labels} />);

  it('lignes avec tirets distincts, marqueurs et tableau équivalent', () => {
    expect(html).toContain('stroke-dasharray');
    expect(html).toContain('data-testid="line"');
    expect(html).toContain('role="group"');
    expect(html).toContain('<table');
    expect(html).toContain('&lt; 5');
  });

  it('valeur manquante : rupture de ligne, aucune courbe pour une série entièrement absente', () => {
    expect((html.match(/data-testid="line"/g) ?? []).length).toBe(1);
  });
});

describe('GanttChart', () => {
  const tasks = [
    {
      key: 'a',
      label: 'Dépôt',
      start: '2027-01-04',
      end: '2027-02-10',
      baselineEnd: '2027-02-01',
      state: 3 as const,
      stateLabel: 'En retard',
    },
    {
      key: 'b',
      label: 'Examen',
      start: '2027-02-10',
      end: '2027-04-01',
      state: 1 as const,
      stateLabel: 'En cours',
    },
  ];
  const html = renderToStaticMarkup(
    <GanttChart
      title="Jalons"
      tasks={tasks}
      labels={{
        ...labels,
        start: 'Début',
        end: 'Fin',
        baselineEnd: 'Fin prévue',
        state: 'État',
        task: 'Jalon',
      }}
    />,
  );

  it('barres à motifs, repère de fin prévue, tableau équivalent, annonce de la tâche active', () => {
    expect((html.match(/data-testid="gantt-bar"/g) ?? []).length).toBe(2);
    expect(html).toContain('Dépôt : 2027-01-04 → 2027-02-10 (En retard)');
    expect(html).toContain('Fin prévue');
    expect(html).toContain('<pattern');
    expect(html).toContain('scope="row"');
  });

  it('liste vide : pas d’erreur, message « non disponible »', () => {
    const empty = renderToStaticMarkup(
      <GanttChart
        title="Vide"
        tasks={[]}
        labels={{ ...labels, start: 'a', end: 'b', baselineEnd: 'c', state: 'd', task: 'e' }}
      />,
    );
    expect(empty).toContain('non disponible');
  });
});

describe('DefinitionTooltip', () => {
  const html = renderToStaticMarkup(
    <DefinitionTooltip
      info={{
        code: 'KPI-M8-001',
        version: 1,
        title: 'Cas d’EI reçus',
        formula: 'Nombre de cas initiaux',
        source: 'API M1',
        period: 'mois',
        exclusions: 'Cas annulés',
        hash: 'abc123',
        statusLabel: 'proposée',
      }}
      labels={{
        button: 'Définition',
        formula: 'Formule',
        source: 'Source',
        period: 'Période',
        exclusions: 'Exclusions',
        version: 'Version',
        hash: 'Empreinte',
      }}
    />,
  );

  it('bouton accessible lié à la région de définition, fermée par défaut', () => {
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls=');
    expect(html).toContain('role="region"');
    expect(html).toContain('hidden=""');
    for (const t of ['Formule', 'Source', 'Période', 'Exclusions', 'v1 (proposée)', 'abc123'])
      expect(html).toContain(t);
  });
});
