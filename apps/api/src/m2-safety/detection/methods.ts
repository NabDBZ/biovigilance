/**
 * Calculs de détection des signaux (lot M2-12 ; REQ-M2-014, 017, 018 ; CIOMS VIII) : fonctions
 * pures sur les cas agrégés de M1 (sans PII).
 *
 * Méthodes :
 * - `case_count_threshold` : nombre de cas par PT dans la période ≥ `threshold` (défaut 3) ;
 * - `interval_rate_change` : taux de la période comparé à la période précédente de même durée,
 *   pondéré par l'exposition si elle est connue ; dépassement si observé ≥ `factor` × attendu
 *   (défaut 2) et observé ≥ `minCases` (défaut 3) ;
 * - `designated_medical_event` : tout cas d'un PT de la liste `ptCodes` (codes séparés par des
 *   virgules) ;
 * - `special_situation_review` : cas portant une situation particulière (grossesse, surdose,
 *   erreur de médication…) ;
 * - `disproportionality_prr` et `disproportionality_ror` (**désactivées par défaut**, indicateur
 *   `m2.detection.disproportionality_enabled`) : tableau 2 × 2 contre la base de fond (tous les
 *   cas de la période dans M1) ; critères d'Evans pour le PRR (PRR ≥ 2, χ² ≥ 4, n ≥ 3) et borne
 *   inférieure de l'IC 95 % > 1 pour le ROR (n ≥ 3) ;
 * - `manual_case_review` : liste des PT observés, aucun dépassement automatique (revue PSQ).
 *
 * Les seuils par défaut sont des valeurs de la littérature (CIOMS VIII, Evans 2001), à confirmer
 * par la SOP de Biomed (QO 13).
 *
 * @packageDocumentation
 */
import type { M2DetectionMethod } from '@biovigil/contracts/m2';
import type { M2AggregateCase } from '../adapters/m1/m1-client.js';

/** Paramètres d'une règle (contrat `m2DetectionRuleBodySchema`). */
export type DetectionParams = Record<string, number | boolean | string>;

/** Résultat par PT (contrat `m2DetectionResultSchema`). */
export interface DetectionResult {
  ptCode: number;
  observed: number;
  expected?: number;
  score?: number;
  exceeded: boolean;
}

/** Tableau de contingence 2 × 2 (a : produit et PT ; b : produit, autres PT ; c : autres produits
 * et PT ; d : autres produits, autres PT). */
export interface Contingency {
  a: number;
  b: number;
  c: number;
  d: number;
}

/** Méthodes de disproportionnalité (soumises à l'indicateur). */
export const DISPROPORTIONALITY_METHODS: readonly M2DetectionMethod[] = [
  'disproportionality_prr',
  'disproportionality_ror',
];

const round = (x: number, digits = 4) => Math.round(x * 10 ** digits) / 10 ** digits;

/** Rapport des proportions de déclaration : (a / (a + b)) / (c / (c + d)). */
export function prr({ a, b, c, d }: Contingency): number | undefined {
  if (a + b === 0 || c + d === 0 || c === 0) return undefined;
  return a / (a + b) / (c / (c + d));
}

/** Rapport de cotes de déclaration : (a × d) / (b × c). */
export function ror({ a, b, c, d }: Contingency): number | undefined {
  if (b === 0 || c === 0) return undefined;
  return (a * d) / (b * c);
}

/** Intervalle de confiance à 95 % du ROR (méthode de Woolf). */
export function rorCi95(t: Contingency): { lower: number; upper: number } | undefined {
  const r = ror(t);
  if (r === undefined || t.a === 0 || t.d === 0) return undefined;
  const se = Math.sqrt(1 / t.a + 1 / t.b + 1 / t.c + 1 / t.d);
  return { lower: Math.exp(Math.log(r) - 1.96 * se), upper: Math.exp(Math.log(r) + 1.96 * se) };
}

/** χ² de Pearson à un degré de liberté (avec correction de Yates). */
export function chiSquareYates({ a, b, c, d }: Contingency): number {
  const n = a + b + c + d;
  const den = (a + b) * (c + d) * (a + c) * (b + d);
  if (den === 0) return 0;
  const diff = Math.max(0, Math.abs(a * d - b * c) - n / 2);
  return (n * diff * diff) / den;
}

/** Nombre de cas (non annulés) par PT. */
export function countByPt(cases: readonly M2AggregateCase[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const c of cases) {
    if (c.nullified) continue;
    for (const pt of new Set(c.pts.map((p) => p.ptCode))) m.set(pt, (m.get(pt) ?? 0) + 1);
  }
  return m;
}

const num = (p: DetectionParams, k: string, dflt: number) =>
  typeof p[k] === 'number' ? (p[k] as number) : dflt;

/** Entrées d'un calcul. */
export interface DetectionInput {
  method: M2DetectionMethod;
  params: DetectionParams;
  /** Cas de la substance dans la période. */
  cases: readonly M2AggregateCase[];
  /** Cas de la substance dans la période précédente de même durée (`interval_rate_change`). */
  baseline?: readonly M2AggregateCase[];
  /** Exposition (patients-années) de la période et de la période précédente, si connue. */
  exposure?: { current?: number; baseline?: number };
  /** Tous les cas de la période dans M1 (disproportionnalité). */
  background?: readonly M2AggregateCase[];
}

/** Calcule les résultats d'une exécution (triés par PT). */
export function computeDetection(input: DetectionInput): DetectionResult[] {
  const observed = countByPt(input.cases);
  const out: DetectionResult[] = [];
  const { params } = input;
  switch (input.method) {
    case 'case_count_threshold': {
      const threshold = num(params, 'threshold', 3);
      for (const [pt, n] of observed)
        out.push({ ptCode: pt, observed: n, exceeded: n >= threshold });
      break;
    }
    case 'interval_rate_change': {
      const factor = num(params, 'factor', 2);
      const minCases = num(params, 'minCases', 3);
      const base = countByPt(input.baseline ?? []);
      const ratio =
        input.exposure?.current && input.exposure.baseline
          ? input.exposure.current / input.exposure.baseline
          : 1;
      for (const [pt, n] of observed) {
        const expected = round((base.get(pt) ?? 0) * ratio);
        const score = expected > 0 ? round(n / expected) : undefined;
        out.push({
          ptCode: pt,
          observed: n,
          expected,
          ...(score !== undefined ? { score } : {}),
          exceeded: n >= minCases && (expected === 0 || n >= factor * expected),
        });
      }
      break;
    }
    case 'designated_medical_event': {
      const list = new Set(
        String(params['ptCodes'] ?? '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0),
      );
      for (const [pt, n] of observed) out.push({ ptCode: pt, observed: n, exceeded: list.has(pt) });
      break;
    }
    case 'special_situation_review': {
      const special = countByPt(input.cases.filter((c) => c.specialSituations.length > 0));
      for (const [pt, n] of observed) {
        const s = special.get(pt) ?? 0;
        out.push({ ptCode: pt, observed: n, score: s, exceeded: s > 0 });
      }
      break;
    }
    case 'disproportionality_prr':
    case 'disproportionality_ror': {
      const minCases = num(params, 'minCases', 3);
      const own = new Set(input.cases.map((c) => c.caseId));
      const others = (input.background ?? []).filter((c) => !own.has(c.caseId) && !c.nullified);
      const otherCounts = countByPt(others);
      const nOwn = input.cases.filter((c) => !c.nullified).length;
      for (const [pt, a] of observed) {
        const t: Contingency = {
          a,
          b: nOwn - a,
          c: otherCounts.get(pt) ?? 0,
          d: others.length - (otherCounts.get(pt) ?? 0),
        };
        if (input.method === 'disproportionality_prr') {
          const v = prr(t);
          const chi2 = chiSquareYates(t);
          out.push({
            ptCode: pt,
            observed: a,
            ...(v !== undefined ? { score: round(v) } : {}),
            exceeded:
              v !== undefined && v >= num(params, 'prrMin', 2) && chi2 >= 4 && a >= minCases,
          });
        } else {
          const v = ror(t);
          const ci = rorCi95(t);
          out.push({
            ptCode: pt,
            observed: a,
            ...(v !== undefined ? { score: round(v) } : {}),
            exceeded: ci !== undefined && ci.lower > 1 && a >= minCases,
          });
        }
      }
      break;
    }
    case 'manual_case_review': {
      for (const [pt, n] of observed) out.push({ ptCode: pt, observed: n, exceeded: false });
      break;
    }
  }
  return out.sort((x, y) => x.ptCode - y.ptCode);
}
