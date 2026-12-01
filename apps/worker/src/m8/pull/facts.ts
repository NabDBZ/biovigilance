/**
 * Conversion des réponses d'API d'agrégats en faits de M8 (lot M8-05), sans PII.
 *
 * Datation (`AGGREGATE_FACT_TIME` du contrat) : `at` = dimension de date déclarée ; sans
 * déclaration, le fait est daté du jour de la lecture (`pulledDay`, indicateurs « à date »).
 * Une ligne dont la date déclarée est inconnue (ex. CAPA non mise en œuvre) n'est pas un fait
 * daté et est ignorée, sauf repli déclaré (`m3.runs` : exécution terminée sinon planifiée).
 *
 * @packageDocumentation
 */
import type { AggregateCase } from '@biovigil/contracts/m1';
import {
  AGGREGATE_FACT_TIME,
  type AggregateEndpointDef,
  type AggregateResponse,
  type M8Fact,
} from '@biovigil/contracts/m8';

/** Replis de datation (dimension suivante si la première est nulle). */
const AT_FALLBACK: Readonly<Record<string, string>> = { 'm3.runs': 'scheduledDay' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

/** Date civile d'une dimension (`YYYY-MM-DD`, ou `YYYY-MM` ramené au 1er du mois). */
function dimDay(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (DATE.test(v)) return v;
  if (MONTH.test(v)) return `${v}-01`;
  return null;
}

/** Faits d'une réponse d'agrégats. */
export function aggregateToFacts(
  def: AggregateEndpointDef,
  res: AggregateResponse,
  pulledDay: string,
): M8Fact[] {
  const time = AGGREGATE_FACT_TIME[def.factKind] ?? {};
  const out: M8Fact[] = [];
  for (const row of res.rows) {
    let at: string | null = pulledDay;
    if (time.at) {
      at = dimDay(row.dims[time.at]);
      const fallback = AT_FALLBACK[def.factKind];
      if (!at && fallback) at = dimDay(row.dims[fallback]);
      if (!at) continue;
    }
    out.push({
      kind: def.factKind,
      at,
      ...(time.until ? { until: dimDay(row.dims[time.until]) } : {}),
      dims: row.dims,
      count: row.count,
      ...(row.sum !== undefined ? { sum: row.sum } : {}),
      pulledDay,
    });
  }
  return out;
}

/** Fait d'un cas de M1 (`GET /api/v1/m1/aggregate/cases`) : un cas = un fait au jour 0. */
export function caseToFact(c: AggregateCase, pulledDay: string): M8Fact {
  const presentationId = [...c.suspectPresentationIds].sort()[0];
  const productId = [...c.suspectProductIds].sort()[0];
  return {
    kind: 'm1.cases',
    at: c.day0,
    dims: {
      nullified: c.nullified,
      // M1 n'expose pas les doublons confirmés : l'exclusion repose sur `nullified` (écart écrit).
      duplicate: false,
      seriousness: c.serious ? 'serious' : 'non_serious',
      expectedness: c.expectedness,
      sourceType: c.sourceType,
      country: c.country ?? null,
      specialSituations: [...c.specialSituations].sort(),
      ...(presentationId ? { presentationId } : {}),
      ...(productId ? { productId } : {}),
    },
    count: 1,
    pulledDay,
  };
}
