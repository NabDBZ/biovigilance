/**
 * Agrégats **sans PII** de l'instantané de compilation de M2 fournis au modèle (IA-01 §3, §5.3
 * étape 2) : liste blanche **par nom**. Tout le reste de l'instantané (identifiants de cas M1,
 * line listing — sexe, groupe d'âge —, requête M1, tabulations détaillées) n'est jamais lu ici.
 *
 * Les valeurs sont celles calculées par M2 (jamais par l'IA) ; le vérificateur s'en sert pour
 * justifier les nombres et dates d'une phrase.
 *
 * @packageDocumentation
 */
import type { JsonValue } from '@biovigil/contracts';

/** Rapport et instantané, réduits aux champs lus. */
export interface AggregateSource {
  report: { number: string; periodStart: string; periodEnd: string };
  snapshot: {
    intervalCaseCount: number;
    cumulativeCaseCount: number;
    tabulations: JsonValue;
    specialSituations: JsonValue;
    literatureSummary: JsonValue;
    signalsSummary: JsonValue;
    meddraVersion: string;
  };
}

/** Agrégat nommé. */
export interface NamedAggregate {
  name: string;
  value: string | number;
}

const NAME = /^[a-z][a-z0-9_.]{0,99}$/;
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined;

/** Clés de totaux admises (`Tabulations.totals`). */
const TOTAL_KEYS = ['cases', 'serious', 'fatal', 'canadian'] as const;
/** Catégories de signaux admises. */
const SIGNAL_CATEGORIES = ['new', 'ongoing', 'closed'] as const;

/** Agrégats de la liste blanche, dans un ordre stable. */
export function snapshotAggregates(src: AggregateSource): NamedAggregate[] {
  const out: NamedAggregate[] = [];
  const push = (name: string, value: string | number | undefined) => {
    if (value === undefined || value === '' || !NAME.test(name)) return;
    out.push({ name, value });
  };
  const { report, snapshot } = src;
  push('report.number', report.number);
  push('report.period_start', report.periodStart.slice(0, 10));
  push('report.period_end', report.periodEnd.slice(0, 10));
  push('cases.interval_count', int(snapshot.intervalCaseCount));
  push('cases.cumulative_count', int(snapshot.cumulativeCaseCount));
  push('cases.meddra_version', snapshot.meddraVersion);

  const totals = isObj(snapshot.tabulations) ? snapshot.tabulations['totals'] : undefined;
  if (isObj(totals)) {
    for (const scope of ['interval', 'cumulative'] as const) {
      const t = totals[scope];
      if (!isObj(t)) continue;
      for (const k of TOTAL_KEYS) push(`totals.${scope}.${k}`, int(t[k]));
    }
  }

  if (isObj(snapshot.specialSituations)) {
    for (const key of Object.keys(snapshot.specialSituations).sort()) {
      const v = snapshot.specialSituations[key];
      if (!/^[a-z][a-z0-9_]{0,40}$/.test(key) || !isObj(v)) continue;
      push(`special_situations.${key}.interval`, int(v['interval']));
      push(`special_situations.${key}.cumulative`, int(v['cumulative']));
    }
  }

  const lit = snapshot.literatureSummary;
  if (isObj(lit) && lit['available'] === true) {
    push('literature.cases_identified', int(lit['casesIdentified']));
    push(
      'literature.findings_count',
      Array.isArray(lit['findings']) ? lit['findings'].length : undefined,
    );
    push('literature.secondary_studies', int(lit['secondaryStudies']));
  }

  if (Array.isArray(snapshot.signalsSummary)) {
    const signals = (snapshot.signalsSummary as unknown[]).filter(isObj);
    for (const c of SIGNAL_CATEGORIES) {
      push(`signals.${c}_count`, signals.filter((s) => s['category'] === c).length);
    }
    signals.forEach((s, i) => {
      const title = typeof s['title'] === 'string' ? s['title'].slice(0, 200) : undefined;
      const cat = s['category'];
      if (title && SIGNAL_CATEGORIES.includes(cat as (typeof SIGNAL_CATEGORIES)[number])) {
        push(`signals.item_${i + 1}.title`, title);
        push(`signals.item_${i + 1}.category`, cat as string);
      }
    });
  }
  return out;
}

/** Agrégats retenus pour une section (préfixes de la configuration). */
export function aggregatesFor(
  all: readonly NamedAggregate[],
  prefixes: readonly string[],
): NamedAggregate[] {
  return all.filter((a) => prefixes.some((p) => a.name.startsWith(p)));
}
