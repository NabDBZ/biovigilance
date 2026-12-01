/**
 * API d'autres modules consommées par M2 (`M2_rapports_signaux.md` §7, « API consommées ») :
 * référence aux contrats publiés, sans recopie des schémas.
 *
 * - **DC-M2-03 (A)** : `GET /api/v1/m1/aggregate/cases` — cas agrégés **sans PII**,
 *   reproductibles à `asOf` (permission `m1.aggregate.read` du compte de service M2). Le contrat
 *   est celui de M1 (`m1/reporting.ts`) : M2 n'en redéfinit aucun champ.
 * - M6 : `POST /api/v1/m6/submissions` (INT-02).
 * - M3 (`GET /api/v1/m3/period-summary`), M0 (référentiel des présentations) et M5
 *   (`GET /api/v1/m5/products/{id}/registration`) : chemins seulement, leurs contrats vivent dans
 *   les sous-chemins de ces modules.
 *
 * @packageDocumentation
 */
import {
  aggregateCasesQuerySchema,
  aggregateCasesResponseSchema,
  aggregateCaseSchema,
  type AggregateCasesQuery,
} from '../m1/reporting.js';
import { M1_ROUTES } from '../m1/routes.js';
import type { ApiRouteDef } from '../api/route.js';

/** Route M1 de l'API agrégée (DC-M2-03), telle que publiée par M1. */
export const M2_M1_AGGREGATE_ROUTE: ApiRouteDef = (() => {
  const r = M1_ROUTES.find((x) => x.method === 'get' && x.path === '/api/v1/m1/aggregate/cases');
  if (!r) throw new Error('contrat M1 : GET /api/v1/m1/aggregate/cases introuvable (DC-M2-03)');
  return r;
})();

/** Schémas de l'API agrégée de M1, réexportés pour l'adaptateur M2 (M2-06). */
export const m2M1AggregateContract = {
  query: aggregateCasesQuerySchema,
  response: aggregateCasesResponseSchema,
  case: aggregateCaseSchema,
} as const;

/** Requête de l'API agrégée M1 envoyée par M2 (conservée dans l'instantané : `m1Query`). */
export type M2M1AggregateQuery = AggregateCasesQuery;

/** Permission attribuée au compte de service M2 dans M1 (DC-M2-03). */
export const M2_M1_SERVICE_PERMISSION = 'm1.aggregate.read' as const;

/** API d'autres modules lues ou appelées par M2. */
export const M2_CONSUMED_APIS = [
  { module: 'm1', method: 'get', path: '/api/v1/m1/aggregate/cases', decision: 'DC-M2-03' },
  { module: 'm6', method: 'post', path: '/api/v1/m6/submissions', decision: 'INT-02' },
  { module: 'm3', method: 'get', path: '/api/v1/m3/period-summary' },
  { module: 'm0', method: 'get', path: '/api/v1/m0/referentials/presentation/{id}' },
  { module: 'm5', method: 'get', path: '/api/v1/m5/products/{id}/registration' },
] as const;
