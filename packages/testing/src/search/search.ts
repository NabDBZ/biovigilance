/**
 * Simulacre en mémoire de `SearchService` (M0 §7.1.9) : filtre plein texte simple inspiré de
 * `websearch_to_tsquery` (mots, « expressions entre guillemets », `OR`, `-exclusion`),
 * insensible à la casse et aux accents, résultats filtrés par ACL (`requiredPermission`),
 * facettes et extraits surlignés (`<b>…</b>`, comme `ts_headline`).
 *
 * @packageDocumentation
 */
import {
  searchIndexInputSchema,
  searchQuerySchema,
  type EntityRef,
  type Page,
  type PageRequest,
  type RequestContext,
  type SavedSearchView,
  type SearchFacets,
  type SearchHit,
  type SearchIndexInput,
  type SearchQuery,
  type SearchService,
  type UUID,
} from '@biovigil/contracts';
import {
  fail,
  paginate,
  parseOrFail,
  requirePermission,
  resolveKit,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';

/** Permission exigée pour voir une entrée `restricted_pii`. */
export const PII_PERMISSION = 'core.pii.unmask';

/** Normalise un texte : minuscules, sans accents. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Requête analysée : groupes conjonctifs d'alternatives, et exclusions. */
export interface ParsedQuery {
  groups: string[][];
  excluded: string[];
}

/** Analyse une requête de type `websearch_to_tsquery`. */
export function parseWebsearch(q: string): ParsedQuery {
  const groups: string[][] = [];
  const excluded: string[] = [];
  let joinNext = false;
  for (const m of q.matchAll(/(-?)"([^"]*)"|(\S+)/g)) {
    const negative = m[1] === '-' || (m[3]?.startsWith('-') ?? false);
    const raw = m[2] ?? (m[3]?.startsWith('-') ? m[3].slice(1) : m[3]) ?? '';
    if (m[3] === 'OR') {
      joinNext = groups.length > 0;
      continue;
    }
    const term = normalizeText(raw.trim());
    if (!term) continue;
    if (negative) {
      excluded.push(term);
      continue;
    }
    const last = groups[groups.length - 1];
    if (joinNext && last) last.push(term);
    else groups.push([term]);
    joinNext = false;
  }
  return { groups, excluded };
}

function countOccurrences(haystack: string, needle: string): number {
  let n = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length))
    n += 1;
  return n;
}

/** Extrait autour de la première occurrence, termes surlignés. */
function headline(text: string, terms: string[]): string {
  // Normalisation caractère par caractère pour garder la correspondance des positions.
  const chars = [...text];
  const norm = chars.map((c) => normalizeText(c));
  const flat = norm.join('');
  const starts: number[] = [];
  let acc = 0;
  for (const n of norm) {
    starts.push(acc);
    acc += n.length;
  }
  const toChar = (pos: number) => {
    let i = 0;
    while (i + 1 < starts.length && (starts[i + 1] as number) <= pos) i += 1;
    return i;
  };
  const ranges: [number, number][] = [];
  for (const t of terms) {
    for (let p = flat.indexOf(t); p !== -1; p = flat.indexOf(t, p + t.length)) {
      ranges.push([toChar(p), toChar(p + t.length - 1) + 1]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const first = ranges[0];
  const from = first ? Math.max(0, first[0] - 60) : 0;
  const to = Math.min(chars.length, (first ? first[1] : 0) + 120);
  let out = '';
  let i = from;
  for (const [s, e] of ranges) {
    if (s < i || s >= to) continue;
    out += chars.slice(i, s).join('') + '<b>' + chars.slice(s, Math.min(e, to)).join('') + '</b>';
    i = Math.min(e, to);
  }
  out += chars.slice(i, to).join('');
  return `${from > 0 ? '…' : ''}${out}${to < chars.length ? '…' : ''}`;
}

function key(e: EntityRef): string {
  return `${e.module}/${e.type}/${e.id}`;
}

/** Simulacre de `SearchService`. */
export class InMemorySearchService implements SearchService {
  readonly kit: BusinessKit;
  private readonly entries = new Map<string, SearchIndexInput>();
  private readonly saved = new Map<UUID, SavedSearchView & { ownerId: UUID }>();

  constructor(options: BusinessMockOptions = {}) {
    this.kit = resolveKit(options);
  }

  /** Nombre d'entrées indexées (outil de test). */
  size(): number {
    return this.entries.size;
  }

  async index(_ctx: RequestContext, input: SearchIndexInput): Promise<void> {
    const parsed = parseOrFail(searchIndexInputSchema, input);
    this.entries.set(key(parsed.source), parsed);
  }

  async remove(_ctx: RequestContext, source: EntityRef): Promise<void> {
    this.entries.delete(key(source));
  }

  async search(
    ctx: RequestContext,
    query: SearchQuery,
    page: PageRequest = {},
  ): Promise<Page<SearchHit> & { facets: SearchFacets }> {
    requirePermission(ctx, 'core.search.use');
    const q = parseOrFail(searchQuerySchema, query);
    const parsed = parseWebsearch(q.q ?? '');
    const hits: (SearchHit & { module: string })[] = [];
    for (const e of this.entries.values()) {
      if (!ctx.actor.permissions.has(e.requiredPermission)) continue;
      // Confidentialité : une entrée `restricted_pii` exige le droit de démasquage.
      if (e.confidentiality === 'restricted_pii' && !ctx.actor.permissions.has(PII_PERMISSION)) {
        continue;
      }
      if (q.modules && !q.modules.includes(e.source.module)) continue;
      if (q.types && !(e.docType && q.types.includes(e.docType))) continue;
      if (q.status && !(e.status && q.status.includes(e.status))) continue;
      if (q.productIds && !q.productIds.some((p) => e.productIds?.includes(p))) continue;
      if (q.dins && !q.dins.some((d) => e.dins?.includes(d))) continue;
      if (
        q.language &&
        q.language !== 'auto' &&
        e.language !== q.language &&
        e.language !== 'bilingual'
      ) {
        continue;
      }
      if (q.from && !(e.occurredAt && e.occurredAt >= q.from)) continue;
      if (q.to && !(e.occurredAt && e.occurredAt <= q.to)) continue;
      const text = normalizeText(`${e.title}\n${e.body}`);
      if (parsed.excluded.some((t) => text.includes(t))) continue;
      if (!parsed.groups.every((g) => g.some((t) => text.includes(t)))) continue;
      const terms = parsed.groups.flat();
      const score = terms.reduce((s, t) => s + countOccurrences(text, t), 0);
      hits.push({
        module: e.source.module,
        source: { ...e.source },
        title: e.title,
        snippet: headline(e.body, terms),
        score,
        ...(e.docType ? { docType: e.docType } : {}),
        ...(e.status ? { status: e.status } : {}),
        ...(e.occurredAt ? { occurredAt: e.occurredAt } : {}),
        urlPath: e.urlPath,
      });
    }
    const sort = q.sort ?? 'relevance';
    hits.sort((a, b) => {
      if (sort === 'relevance') return b.score - a.score || a.title.localeCompare(b.title);
      const da = a.occurredAt ?? '';
      const db = b.occurredAt ?? '';
      return sort === 'date_asc' ? da.localeCompare(db) : db.localeCompare(da);
    });
    const facets: SearchFacets = {};
    const bump = (facet: string, value: string | undefined) => {
      if (!value) return;
      const list = (facets[facet] ??= []);
      const found = list.find((x) => x.value === value);
      if (found) found.count += 1;
      else list.push({ value, count: 1 });
    };
    for (const h of hits) {
      bump('module', h.module);
      bump('docType', h.docType);
      bump('status', h.status);
    }
    const pageOut = paginate(
      hits.map(({ module: _m, ...h }) => h),
      page,
    );
    return { ...pageOut, facets };
  }

  async saveSearch(
    ctx: RequestContext,
    name: string,
    query: SearchQuery,
    shared = false,
  ): Promise<{ id: UUID }> {
    requirePermission(ctx, 'core.search.use');
    if (!name.trim()) fail('VALIDATION', 'search.errors.name_required');
    const parsed = parseOrFail(searchQuerySchema, query);
    const id = this.kit.id();
    this.saved.set(id, { id, name: name.trim(), query: parsed, shared, ownerId: ctx.actor.id });
    return { id };
  }

  async listSavedSearches(ctx: RequestContext): Promise<SavedSearchView[]> {
    requirePermission(ctx, 'core.search.use');
    return [...this.saved.values()]
      .filter((s) => s.ownerId === ctx.actor.id || s.shared)
      .map(({ ownerId: _o, ...s }) => ({ ...s }));
  }

  /** Supprime une recherche sauvegardée de l'utilisateur (endpoint `DELETE /saved-searches/{id}`). */
  async deleteSavedSearch(ctx: RequestContext, id: UUID): Promise<void> {
    requirePermission(ctx, 'core.search.use');
    const s = this.saved.get(id);
    if (!s) fail('NOT_FOUND', 'search.errors.saved_not_found');
    if (s.ownerId !== ctx.actor.id) fail('FORBIDDEN', 'search.errors.not_owner');
    this.saved.delete(id);
  }
}
