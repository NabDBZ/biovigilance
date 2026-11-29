/**
 * Tabulations du RSA (lot M2-06 ; M2 §3.1 étape 5, REQ-M2-007) à partir des cas agrégés de M1 :
 * intervalle et cumul par SOC et PT × gravité × caractère attendu × origine (Canada ou étranger)
 * × source ; issues fatales ; situations particulières ; listing des cas **sans PII**
 * (identifiant M1, groupe d'âge, sexe, pays, termes MedDRA). Fonctions pures, triées : même entrée,
 * même sortie (hachage reproductible).
 *
 * @packageDocumentation
 */
import type { M2AggregateCase } from '../adapters/m1/m1-client.js';

/** Origine d'un cas (volet canadien, REQ-M2-007). */
export type CaseOrigin = 'CA' | 'foreign' | 'unknown';

const originOf = (c: M2AggregateCase): CaseOrigin =>
  c.country ? (c.country === 'CA' ? 'CA' : 'foreign') : 'unknown';

/** Ligne de tabulation SOC/PT. */
export interface TabulationRow {
  socCode: number;
  ptCode: number;
  serious: boolean;
  expectedness: string;
  origin: CaseOrigin;
  sourceType: string;
  interval: number;
  cumulative: number;
}

/** Ligne du listing (annexe, sans PII). */
export interface LineListingRow {
  caseId: string;
  versionNo: number;
  day0: string;
  country: string | null;
  sex: string;
  ageGroup: string | null;
  serious: boolean;
  outcome: string;
  ptCodes: number[];
}

/** Tabulations complètes. */
export interface Tabulations {
  rows: TabulationRow[];
  totals: {
    interval: { cases: number; serious: number; fatal: number; canadian: number };
    cumulative: { cases: number; serious: number; fatal: number; canadian: number };
  };
  lineListing: LineListingRow[];
}

/** Comptes des situations particulières (erreurs, surdoses, mésusage, grossesse…). */
export type SpecialSituationCounts = Record<string, { interval: number; cumulative: number }>;

const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

function totals(cases: readonly M2AggregateCase[]) {
  return {
    cases: cases.length,
    serious: cases.filter((c) => c.serious).length,
    fatal: cases.filter((c) => c.outcome === 'fatal' || c.seriousnessCriteria.includes('death'))
      .length,
    canadian: cases.filter((c) => c.country === 'CA').length,
  };
}

/** Cas retenus : hors cas annulés (`nullified`). */
export function retained(cases: readonly M2AggregateCase[]): M2AggregateCase[] {
  return cases.filter((c) => !c.nullified);
}

/** Construit les tabulations (cas de l'intervalle ⊆ cas cumulés). */
export function tabulate(
  interval: readonly M2AggregateCase[],
  cumulative: readonly M2AggregateCase[],
): Tabulations {
  const intervalIds = new Set(interval.map((c) => c.caseId));
  const map = new Map<string, TabulationRow>();
  for (const c of cumulative) {
    const seen = new Set<string>();
    for (const pt of c.pts) {
      const key = [
        pt.socCode,
        pt.ptCode,
        c.serious,
        c.expectedness,
        originOf(c),
        c.sourceType,
      ].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const row = map.get(key) ?? {
        socCode: pt.socCode,
        ptCode: pt.ptCode,
        serious: c.serious,
        expectedness: c.expectedness,
        origin: originOf(c),
        sourceType: c.sourceType,
        interval: 0,
        cumulative: 0,
      };
      row.cumulative += 1;
      if (intervalIds.has(c.caseId)) row.interval += 1;
      map.set(key, row);
    }
  }
  const rows = [...map.values()].sort(
    (a, b) =>
      cmp(a.socCode, b.socCode) ||
      cmp(a.ptCode, b.ptCode) ||
      cmp(String(a.serious), String(b.serious)) ||
      cmp(a.expectedness, b.expectedness) ||
      cmp(a.origin, b.origin) ||
      cmp(a.sourceType, b.sourceType),
  );
  const lineListing = [...interval]
    .sort((a, b) => cmp(a.caseId, b.caseId))
    .map((c) => ({
      caseId: c.caseId,
      versionNo: c.versionNo,
      day0: c.day0,
      country: c.country ?? null,
      sex: c.sex,
      ageGroup: c.ageGroup ?? null,
      serious: c.serious,
      outcome: c.outcome,
      ptCodes: [...new Set(c.pts.map((p) => p.ptCode))].sort((a, b) => a - b),
    }));
  return {
    rows,
    totals: { interval: totals(interval), cumulative: totals(cumulative) },
    lineListing,
  };
}

/** Situations particulières (intervalle et cumul), clés triées. */
export function specialSituations(
  interval: readonly M2AggregateCase[],
  cumulative: readonly M2AggregateCase[],
): SpecialSituationCounts {
  const out: SpecialSituationCounts = {};
  const add = (cases: readonly M2AggregateCase[], k: 'interval' | 'cumulative') => {
    for (const c of cases) {
      for (const s of new Set(c.specialSituations)) {
        out[s] ??= { interval: 0, cumulative: 0 };
        out[s][k] += 1;
      }
    }
  };
  add(interval, 'interval');
  add(cumulative, 'cumulative');
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => cmp(a, b)));
}

/** Version MedDRA la plus récente des termes (format `NN.N`). */
export function latestMeddraVersion(cases: readonly M2AggregateCase[]): string | undefined {
  const versions = cases.flatMap((c) => c.pts.map((p) => p.meddraVersion));
  return versions.sort((a, b) => Number(a) - Number(b)).at(-1);
}
