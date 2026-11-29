/**
 * API d'autres modules consommées par M3 (`M3_veille_bibliographique.md` §7), par référence aux
 * contrats publiés (aucune recopie) :
 * - **DC-M3-01 (AM)** : `POST /api/v1/m1/cases/from-literature` — chemin unique de création
 *   d'un cas de littérature (INT-06), idempotent sur `m3OutcomeId` ; les champs de l'auteur
 *   (`primarySourceAuthor`) sont marqués PII dans le contrat M1 ;
 * - **DC-M3-02 (A)** : `GET /api/v1/m1/cases/search?pmid&doi`, sans PII ;
 * - **DC-M3-03 (A)** : `SearchRecordService.create` (M0 §7.1.12), dans la transaction de
 *   l'exécution (`createSearchRecordInputSchema` du socle).
 *
 * @packageDocumentation
 */
import type { ApiRouteDef } from '../api/route.js';
import {
  literatureCaseCreateBodySchema,
  literatureCaseCreateResultSchema,
  literatureCaseSearchQuerySchema,
  literatureCaseSearchResultSchema,
} from '../m1/intake.js';
import { M1_ROUTES } from '../m1/routes.js';
import { createSearchRecordInputSchema } from '../search-records.js';

function m1Route(method: ApiRouteDef['method'], path: string, decision: string): ApiRouteDef {
  const r = M1_ROUTES.find((x) => x.method === method && x.path === path);
  if (!r) throw new Error(`contrat M1 : ${method.toUpperCase()} ${path} introuvable (${decision})`);
  return r;
}

/** Route M1 de création d'un cas de littérature (DC-M3-01). */
export const M3_M1_FROM_LITERATURE_ROUTE = m1Route(
  'post',
  '/api/v1/m1/cases/from-literature',
  'DC-M3-01',
);
/** Route M1 de recherche des cas par PMID ou DOI (DC-M3-02). */
export const M3_M1_CASE_SEARCH_ROUTE = m1Route('get', '/api/v1/m1/cases/search', 'DC-M3-02');

/** Schémas des API de M1 et de M0 utilisées par M3 (réexportés pour les adaptateurs). */
export const m3ConsumedContracts = {
  fromLiterature: {
    body: literatureCaseCreateBodySchema,
    result: literatureCaseCreateResultSchema,
  },
  caseSearch: { query: literatureCaseSearchQuerySchema, result: literatureCaseSearchResultSchema },
  searchRecord: { input: createSearchRecordInputSchema },
} as const;

/** Permissions attribuées au compte de service M3 dans M1. */
export const M3_M1_SERVICE_PERMISSIONS = [
  'm1.case.create_from_literature',
  'm1.literature_case.search',
] as const;
