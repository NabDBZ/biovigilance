/**
 * Index de recherche unifié (M0 §7.1.9 ; implémentation `packages/search`).
 *
 * Le corps indexé ne contient aucune PII : les `piiPaths` des entités sont retirés par M0.
 * Les résultats sont filtrés par ACL (`requiredPermission`, confidentialité).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoInstantSchema,
  moduleCodeSchema,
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
import {
  confidentialitySchema,
  dinSchema,
  docLanguageSchema,
  type Confidentiality,
  type DocLanguage,
} from './enums.js';

/** Entrée d'indexation (upsert idempotent). */
export interface SearchIndexInput {
  source: EntityRef;
  title: string;
  /** Texte sans PII (les piiPaths sont retirés par M0). */
  body: string;
  language: DocLanguage;
  productIds?: UUID[];
  dins?: string[];
  docType?: string;
  status?: string;
  confidentiality: Confidentiality;
  requiredPermission: string;
  occurredAt?: IsoInstant;
  urlPath: string;
}

/** Schéma d'un {@link SearchIndexInput}. */
export const searchIndexInputSchema = z
  .object({
    source: entityRefSchema,
    title: z.string().max(1000),
    body: z.string(),
    language: docLanguageSchema,
    productIds: z.array(uuidSchema).optional(),
    dins: z.array(dinSchema).optional(),
    docType: z.string().optional(),
    status: z.string().optional(),
    confidentiality: confidentialitySchema,
    requiredPermission: z.string().min(1),
    occurredAt: isoInstantSchema.optional(),
    urlPath: z.string().startsWith('/'),
  })
  .strict();

/** Requête de recherche. */
export interface SearchQuery {
  /** Syntaxe `websearch_to_tsquery` : guillemets, OR, -exclusion. */
  q?: string;
  language?: 'fr' | 'en' | 'auto';
  modules?: ModuleCode[];
  types?: string[];
  productIds?: UUID[];
  dins?: string[];
  status?: string[];
  from?: IsoInstant;
  to?: IsoInstant;
  sort?: 'relevance' | 'date_desc' | 'date_asc';
}

/** Schéma d'une {@link SearchQuery} (corps JSON, ex. recherche sauvegardée). */
export const searchQuerySchema = z
  .object({
    q: z.string().max(1000).optional(),
    language: z.enum(['fr', 'en', 'auto']).optional(),
    modules: z.array(moduleCodeSchema).optional(),
    types: z.array(z.string()).optional(),
    productIds: z.array(uuidSchema).optional(),
    dins: z.array(dinSchema).optional(),
    status: z.array(z.string()).optional(),
    from: isoInstantSchema.optional(),
    to: isoInstantSchema.optional(),
    sort: z.enum(['relevance', 'date_desc', 'date_asc']).optional(),
  })
  .strict();

/** Résultat de recherche. */
export interface SearchHit {
  source: EntityRef;
  title: string;
  /** Extrait `ts_headline`. */
  snippet: string;
  score: number;
  docType?: string;
  status?: string;
  occurredAt?: IsoInstant;
  urlPath: string;
}

/** Schéma d'un {@link SearchHit}. */
export const searchHitSchema = z
  .object({
    source: entityRefSchema,
    title: z.string(),
    snippet: z.string(),
    score: z.number(),
    docType: z.string().optional(),
    status: z.string().optional(),
    occurredAt: isoInstantSchema.optional(),
    urlPath: z.string(),
  })
  .strict();

/** Facettes d'une recherche. */
export type SearchFacets = Record<string, { value: string; count: number }[]>;

/** Recherche sauvegardée. */
export interface SavedSearchView {
  id: UUID;
  name: string;
  query: SearchQuery;
  shared: boolean;
}

/** Service de recherche. */
export interface SearchService {
  /** Upsert idempotent. */
  index(ctx: RequestContext & { tx?: TxClient }, input: SearchIndexInput): Promise<void>;
  remove(ctx: RequestContext & { tx?: TxClient }, source: EntityRef): Promise<void>;
  search(
    ctx: RequestContext,
    query: SearchQuery,
    page: PageRequest,
  ): Promise<Page<SearchHit> & { facets: SearchFacets }>;
  saveSearch(
    ctx: RequestContext,
    name: string,
    query: SearchQuery,
    shared?: boolean,
  ): Promise<{ id: UUID }>;
  listSavedSearches(ctx: RequestContext): Promise<SavedSearchView[]>;
}
