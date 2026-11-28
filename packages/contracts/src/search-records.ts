/**
 * Trace des recherches réglementaires (veille, littérature, BDPP…) : `SearchRecordService`
 * (décision DC-M3-03, `04_registres_transverses.md` §1 ; CR-M5-02).
 *
 * Ajout seulement, audité, écrit dans la transaction de l'exécution ; lecture par
 * `GET /api/v1/m0/search-records` (aucun endpoint public d'écriture).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoInstantSchema,
  moduleCodeSchema,
  pageRequestQuerySchema,
  uuidSchema,
  type EntityRef,
  type IsoInstant,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';
import { searchRecordSourceSchema, type SearchRecordSource } from './enums.js';

/** Entrée de `SearchRecordService.create`. */
export interface CreateSearchRecordInput {
  source: SearchRecordSource;
  sourceModule: ModuleCode;
  /** Requête exécutée (stratégie, mots-clés) : sans PII. */
  query: string;
  runAt: IsoInstant;
  resultsCount: number;
  reviewerId?: UUID;
  evidenceDocumentId?: UUID;
  /** Entité détaillée du module (ex. exécution de veille M3, ingestion M5). */
  detailRef?: EntityRef;
}

/** Schéma d'un {@link CreateSearchRecordInput}. */
export const createSearchRecordInputSchema = z
  .object({
    source: searchRecordSourceSchema,
    sourceModule: moduleCodeSchema,
    query: z.string().min(1).max(20000),
    runAt: isoInstantSchema,
    resultsCount: z.number().int().nonnegative(),
    reviewerId: uuidSchema.optional(),
    evidenceDocumentId: uuidSchema.optional(),
    detailRef: entityRefSchema.optional(),
  })
  .strict();

/** Ligne de la trace des recherches. */
export interface SearchRecordView {
  id: UUID;
  source: SearchRecordSource;
  query: string;
  runAt: IsoInstant;
  resultsCount: number;
  evidenceDocumentId?: UUID;
}

/** Schéma d'une {@link SearchRecordView}. */
export const searchRecordViewSchema = z
  .object({
    id: uuidSchema,
    source: searchRecordSourceSchema,
    query: z.string(),
    runAt: isoInstantSchema,
    resultsCount: z.number().int().nonnegative(),
    evidenceDocumentId: uuidSchema.optional(),
  })
  .strict();

/** Filtre de `SearchRecordService.list`. */
export interface SearchRecordFilter {
  source?: SearchRecordSource[];
  sourceModule?: ModuleCode;
  from?: IsoInstant;
  to?: IsoInstant;
}

/** Chaîne de requête de `GET /api/v1/m0/search-records`. */
export const searchRecordsQuerySchema = pageRequestQuerySchema.extend({
  source: z
    .preprocess(
      (v) => (typeof v === 'string' ? v.split(',').filter((x) => x.length > 0) : v),
      z.array(searchRecordSourceSchema),
    )
    .optional(),
  sourceModule: moduleCodeSchema.optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

/** Service d'écriture et de lecture de la trace des recherches (DC-M3-03). */
export interface SearchRecordService {
  /** Ajout seulement ; audité ; dans la transaction de l'exécution. */
  create(
    ctx: RequestContext & { tx: TxClient },
    input: CreateSearchRecordInput,
  ): Promise<{ id: UUID }>;
  list(
    ctx: RequestContext,
    filter: SearchRecordFilter,
    page: PageRequest,
  ): Promise<Page<SearchRecordView>>;
}
