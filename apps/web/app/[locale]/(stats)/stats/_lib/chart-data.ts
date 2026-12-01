/**
 * Transformation des séries de l'API en séries de graphiques accessibles (`@biovigil/ui`) :
 * libellés lisibles (clés `m8.series.*`), valeurs masquées (« < N ») et manquantes conservées,
 * choix du type de graphique selon l'unité. Fonctions pures.
 */
import type { ChartPoint, ChartSeries } from '@biovigil/ui';
import type { M8SeriesData } from './api-client';

/** Traducteur minimal (next-intl `useTranslations('m8')`). */
export interface SeriesTranslator {
  has(key: string): boolean;
  text(key: string): string;
}

/** Libellé d'une série : `series.<clé>` ; `partie:valeur` → « partie : valeur » ; sinon la clé brute. */
export function seriesLabel(key: string, t: SeriesTranslator): string {
  if (t.has(`series.${key}`)) return t.text(`series.${key}`);
  const i = key.indexOf(':');
  if (i > 0) {
    const part = key.slice(0, i);
    const value = key.slice(i + 1);
    const left = t.has(`series.${part}`) ? t.text(`series.${part}`) : part;
    const right = t.has(`series.${value}`) ? t.text(`series.${value}`) : value;
    return `${left} : ${right}`;
  }
  return key;
}

/** Séries de graphique d'une réponse (période principale). */
export function toChartSeries(
  series: M8SeriesData['series'],
  t: SeriesTranslator,
  suffix = '',
): ChartSeries[] {
  return series.map((s) => ({
    key: s.key,
    label: `${seriesLabel(s.key, t)}${suffix}`,
    points: s.points.map(
      (p): ChartPoint => ({
        x: p.bucket,
        value: p.value,
        ...(p.display ? { display: p.display } : {}),
        suppressed: p.suppressed,
      }),
    ),
  }));
}

/** Type de graphique : courbes pour les rapports, taux et durées ; barres pour les comptes et sommes. */
export function chartKind(unit: string): 'line' | 'bar' {
  return ['ratio', 'rate_per_1000', 'days', 'hours'].includes(unit) ? 'line' : 'bar';
}

/** Vrai si la réponse n'a aucune valeur (toutes manquantes ou aucune série). */
export function isEmptySeries(s: M8SeriesData): boolean {
  return s.series.every((x) => x.points.every((p) => p.value === null && !p.suppressed));
}
