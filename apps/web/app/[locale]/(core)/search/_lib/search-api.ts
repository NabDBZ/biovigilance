/**
 * Client typé de la recherche (lot M0-41, écran E12) : `GET /search`, recherches sauvegardées.
 * Schémas de `@biovigil/contracts` ; extraits rendus sans `innerHTML` (`snippetSegments`).
 */
import {
  m0Api,
  pageSchema,
  searchHitSchema,
  searchQuerySchema,
  type SearchQuery,
} from '@biovigil/contracts';
import { z } from 'zod';
import { parseInput, request, type Query } from '../../documents/_lib/api-client';

export type SearchHit = z.infer<typeof searchHitSchema>;
export const searchResponseSchema = pageSchema(searchHitSchema).extend({
  facets: m0Api.searchFacetsSchema,
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;

export const savedSearchSchema = z.object({
  id: z.string(),
  name: z.string(),
  query: searchQuerySchema,
  shared: z.boolean(),
});
export type SavedSearch = z.infer<typeof savedSearchSchema>;

const saveBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    query: searchQuerySchema,
    shared: z.boolean(),
  })
  .strict();

/** Paramètres de chaîne de requête d'une recherche. */
export function toQuery(query: SearchQuery, cursor?: string): Query {
  return {
    q: query.q?.trim() || undefined,
    language: query.language,
    modules: query.modules,
    types: query.types,
    dins: query.dins,
    status: query.status,
    productIds: query.productIds,
    from: query.from,
    to: query.to,
    sort: query.sort,
    cursor,
    limit: 20,
  };
}

/** Requête lue dans l'URL de l'écran (`?q=…&dins=…`). */
export function queryFromParams(params: URLSearchParams): SearchQuery {
  const list = (k: string) => {
    const v = params.get(k);
    return v ? v.split(',').filter(Boolean) : undefined;
  };
  const lang = params.get('language');
  const sort = params.get('sort');
  const q: SearchQuery = {
    ...(params.get('q') ? { q: params.get('q') as string } : {}),
    ...(lang === 'fr' || lang === 'en' || lang === 'auto' ? { language: lang } : {}),
    ...(list('types') ? { types: list('types') } : {}),
    ...(list('status') ? { status: list('status') } : {}),
    ...(list('dins') ? { dins: (list('dins') ?? []).filter((d) => /^\d{8}$/.test(d)) } : {}),
    ...(sort === 'relevance' || sort === 'date_desc' || sort === 'date_asc' ? { sort } : {}),
  };
  const parsed = searchQuerySchema.safeParse(q);
  return parsed.success ? parsed.data : {};
}

/** Chaîne de requête de l'URL de l'écran. */
export function paramsFromQuery(query: SearchQuery): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return p.toString();
}

/** Segments d'un extrait (`<b>…</b>` de l'API) ; le texte est désechappé, jamais injecté. */
export function snippetSegments(snippet: string): { text: string; mark: boolean }[] {
  const unescape = (s: string) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  const out: { text: string; mark: boolean }[] = [];
  let last = 0;
  for (const m of snippet.matchAll(/<b>(.*?)<\/b>/g)) {
    if (m.index > last) out.push({ text: unescape(snippet.slice(last, m.index)), mark: false });
    out.push({ text: unescape(m[1] ?? ''), mark: true });
    last = m.index + m[0].length;
  }
  if (last < snippet.length) out.push({ text: unescape(snippet.slice(last)), mark: false });
  return out;
}

export const searchApi = {
  search: async (query: SearchQuery, cursor?: string) =>
    request('GET', '/search', { query: toQuery(query, cursor), schema: searchResponseSchema }),
  saved: async () => request('GET', '/saved-searches', { schema: z.array(savedSearchSchema) }),
  save: async (name: string, query: SearchQuery, shared: boolean) =>
    request('POST', '/saved-searches', {
      body: parseInput(saveBodySchema, { name, query, shared }),
      schema: z.object({ id: z.string() }),
    }),
  remove: async (id: string) =>
    request('DELETE', `/saved-searches/${encodeURIComponent(id)}`, { schema: z.unknown() }),
};
