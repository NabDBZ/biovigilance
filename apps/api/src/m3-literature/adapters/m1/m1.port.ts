/**
 * Port vers l'API publique de M1 (jamais sa base) :
 * - DC-M3-01 : `POST /api/v1/m1/cases/from-literature`, idempotent sur `m3OutcomeId`, seul
 *   chemin de création d'un cas de littérature (INT-06) ;
 * - DC-M3-02 : `GET /api/v1/m1/cases/search?pmid&doi`, sans PII.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import type { z } from 'zod';
import type { m3ConsumedContracts } from '@biovigil/contracts/m3';

/** Corps de DC-M3-01. */
export type M1LiteratureCaseBody = z.input<typeof m3ConsumedContracts.fromLiterature.body>;
/** Réponse de DC-M3-01. */
export type M1LiteratureCaseResult = z.output<typeof m3ConsumedContracts.fromLiterature.result>;
/** Requête et réponse de DC-M3-02. */
export type M1CaseSearchQuery = z.input<typeof m3ConsumedContracts.caseSearch.query>;
export type M1CaseSearchResult = z.output<typeof m3ConsumedContracts.caseSearch.result>;

/** Erreur de transport vers M1 (M1 indisponible : file de réessai). */
export class M1UnavailableError extends Error {
  constructor(public readonly code: string) {
    super(`m1 indisponible : ${code}`);
    this.name = 'M1UnavailableError';
  }
}

/** Port M1 de M3. */
export interface M3M1Port {
  createCaseFromLiterature(
    ctx: RequestContext,
    body: M1LiteratureCaseBody,
  ): Promise<M1LiteratureCaseResult>;
  searchCases(ctx: RequestContext, query: M1CaseSearchQuery): Promise<M1CaseSearchResult>;
}
