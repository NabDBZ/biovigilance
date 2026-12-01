/**
 * Test de charge de la recherche (lot M0-44) : requêtes représentatives répétées sur le jeu de
 * 10 ans, mesure des temps de réponse du service (`PrismaSearchService.search`, ACL et facettes
 * comprises) et percentiles. Seuil : p95 < 2 s (`01_architecture.md` §7, REQ-M0-043).
 *
 * @packageDocumentation
 */
import type { RequestContext, SearchQuery, SearchService } from '@biovigil/contracts';
import { percentile } from './dataset.js';

/** Requêtes représentatives (FR, EN, filtres, sans texte). */
export const REPRESENTATIVE_QUERIES: readonly SearchQuery[] = [
  { q: 'pharmacovigilance méthylphénidate', dins: ['99000001'] },
  { q: 'reaction indesirable grave', language: 'fr' },
  { q: 'serious adverse reaction', language: 'en' },
  { q: '"rapport périodique" -rappel' },
  { q: 'inspection OR conformité', status: ['signed'] },
  { q: 'procédure', sort: 'date_desc' },
  { dins: ['99000005'], sort: 'date_desc' },
  { q: 'monographie', from: '2020-01-01T00:00:00Z', to: '2022-12-31T23:59:59Z' },
];

/** Résultat du test de charge. */
export interface LoadTestReport {
  runs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  thresholdMs: number;
  passed: boolean;
  perQuery: { query: SearchQuery; p95Ms: number; total: number }[];
}

/** Exécute le test de charge. */
export async function runSearchLoadTest(
  search: Pick<SearchService, 'search'>,
  ctx: RequestContext,
  options: { iterations?: number; thresholdMs?: number; queries?: readonly SearchQuery[] } = {},
): Promise<LoadTestReport> {
  const iterations = options.iterations ?? 5;
  const thresholdMs = options.thresholdMs ?? 2000;
  const queries = options.queries ?? REPRESENTATIVE_QUERIES;
  const all: number[] = [];
  const perQuery: LoadTestReport['perQuery'] = [];
  // Préchauffage (plans et cache des groupes d'accès), non mesuré.
  await search.search(ctx, queries[0] ?? {}, { limit: 20 });
  for (const query of queries) {
    const times: number[] = [];
    let total = 0;
    for (let i = 0; i < iterations; i += 1) {
      const t0 = performance.now();
      const r = await search.search(ctx, query, { limit: 20 });
      times.push(performance.now() - t0);
      total = r.total ?? r.items.length;
    }
    all.push(...times);
    perQuery.push({ query, p95Ms: Math.round(percentile(times, 95)), total });
  }
  const p95Ms = Math.round(percentile(all, 95));
  return {
    runs: all.length,
    p50Ms: Math.round(percentile(all, 50)),
    p95Ms,
    maxMs: Math.round(Math.max(...all)),
    thresholdMs,
    passed: p95Ms < thresholdMs,
    perQuery,
  };
}
