/**
 * Entrées de l'API de recherche (lot M0-41) : conversion de la chaîne de requête de
 * `GET /search` (`m0Api.searchQueryStringSchema`) en `SearchQuery` + `PageRequest`, et corps des
 * recherches sauvegardées. Le contrôleur Nest vit dans `apps/api/src/m0-core/search`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { m0Api, searchQuerySchema, type PageRequest, type SearchQuery } from '@biovigil/contracts';

/** Corps de `POST /saved-searches`. */
export const saveSearchBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    query: searchQuerySchema,
    shared: z.boolean(),
  })
  .strict();

/** Requête et page tirées de la chaîne de requête. */
export function parseSearchQueryString(raw: unknown): { query: SearchQuery; page: PageRequest } {
  const q = m0Api.searchQueryStringSchema.parse(raw);
  const query: SearchQuery = {
    ...(q.q !== undefined && q.q.trim() ? { q: q.q } : {}),
    ...(q.language ? { language: q.language } : {}),
    ...(q.modules?.length ? { modules: q.modules } : {}),
    ...(q.types?.length ? { types: q.types } : {}),
    ...(q.productIds?.length ? { productIds: q.productIds } : {}),
    ...(q.dins?.length ? { dins: q.dins } : {}),
    ...(q.status?.length ? { status: q.status } : {}),
    ...(q.from ? { from: q.from } : {}),
    ...(q.to ? { to: q.to } : {}),
    ...(q.sort ? { sort: q.sort } : {}),
  };
  return {
    query,
    page: { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
  };
}

/** Chaîne de requête d'une `SearchQuery` (liens partagés, recherches sauvegardées). */
export function toQueryString(query: SearchQuery): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === '') continue;
    params.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return params.toString();
}
