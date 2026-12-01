/**
 * `PrismaSearchService` (contrat `SearchService`, M0 §7.1.9 ; lot M0-40) sur la table
 * `search_entries` : configurations plein texte `biovigil_fr` (`french` + `unaccent`) et
 * `biovigil_en`, colonnes `tsv_fr`/`tsv_en` générées et indexées (GIN), syntaxe
 * `websearch_to_tsquery` (guillemets, `OR`, `-exclusion`), filtre ACL en SQL (voir `acl.ts`),
 * facettes, tri, extraits surlignés sûrs et recherches sauvegardées (les siennes et les
 * partagées).
 *
 * Aucune PII n'est indexée : les indexeurs retirent les `piiPaths` (voir `indexers/`), une entrée
 * `restricted_pii` est indexée sans texte par le dépôt documentaire et n'est visible qu'avec le
 * droit de démasquage.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  MAX_PAGE_LIMIT,
  searchIndexInputSchema,
  searchQuerySchema,
  type AuthzService,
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
import type { Prisma, PrismaClient } from '@prisma/client';
import { SEARCH_PERMISSION, allowedGroups, type AccessGroup, type AllowedGroup } from './acl.js';
import { HEADLINE_OPTIONS, escapeHtml, safeSnippet } from './snippet.js';

/** Dépendances du service. */
export interface PrismaSearchServiceDeps {
  db: PrismaClient;
  authz: Pick<AuthzService, 'can' | 'assert'>;
  /** Durée de mise en cache des groupes d'accès présents dans l'index (défaut 30 s). */
  groupsTtlMs?: number;
  now?: () => Date;
}

/** Résultat d'une recherche. */
export type SearchResult = Page<SearchHit> & { facets: SearchFacets };

/** Facettes calculées. */
export const FACET_KEYS = ['module', 'docType', 'status', 'language'] as const;

/** Taille de page par défaut. */
export const DEFAULT_SEARCH_LIMIT = 20;

type Tx = Prisma.TransactionClient;

interface Row {
  source_module: string;
  source_type: string;
  source_id: string;
  title: string;
  snippet: string | null;
  score: number;
  doc_type: string | null;
  status: string | null;
  occurred_at: Date | null;
  url_path: string;
  required_permission: string;
  confidentiality: string;
  signed: boolean;
}

function groupKey(g: AccessGroup): string {
  return `${g.requiredPermission}\u0000${g.confidentiality}\u0000${g.signed ? 1 : 0}`;
}

/** Curseur de page (décalage, opaque pour l'appelant). */
export function encodeOffset(offset: number): string {
  return Buffer.from(`o:${offset}`, 'utf8').toString('base64url');
}

/** Décode un curseur de page. */
export function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const m = /^o:(\d{1,9})$/.exec(raw);
  if (!m) throw new BiovigilError('VALIDATION', 'errors.search.invalid_cursor');
  return Number(m[1]);
}

/** Clause SQL et paramètres construits pour une requête. */
export interface CompiledQuery {
  where: string;
  params: unknown[];
  /** Expression du score. */
  rank: string;
  /** Expression `tsquery` selon la langue de l'entrée (extrait), ou `null` sans texte. */
  headlineQuery: string | null;
}

/**
 * Requête par préfixe (`to_tsquery`) d'un texte sans opérateur de recherche : chaque mot devient
 * `mot:*`, reliés par `&`. « SYNTH » trouve alors « SYNTHÉTIQUE » (la saisie au fil de l'eau de
 * la recherche globale), en plus de la correspondance par mots entiers de `websearch_to_tsquery`.
 * La casse et les accents sont traités par les configurations `biovigil_fr`/`biovigil_en`
 * (`unaccent`, minuscules). Seuls des lettres et des chiffres sont gardés : la chaîne produite
 * ne peut pas contenir de syntaxe `tsquery`. `null` si le texte utilise la syntaxe avancée
 * (guillemets, `OR`, exclusion) ou ne contient aucun mot.
 */
export function prefixTsQuery(q: string): string | null {
  if (/["]/.test(q) || /(^|\s)-\S/.test(q) || /(^|\s)OR(\s|$)/.test(q)) return null;
  // Un mot d'une lettre (« l' », « d' ») ne sert pas de préfixe : il couvrirait tout l'index.
  const words = (q.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2);
  if (words.length === 0) return null;
  return words.map((w) => `${w}:*`).join(' & ');
}

/** Compile les filtres d'une {@link SearchQuery} et l'ACL en SQL paramétré. */
export function compileQuery(query: SearchQuery, groups: readonly AllowedGroup[]): CompiledQuery {
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where: string[] = ['e.deleted_at IS NULL'];
  where.push(
    `(e.required_permission, e.confidentiality::text, COALESCE(e.status = 'signed', false)) IN (SELECT * FROM unnest(${p(
      groups.map((g) => g.requiredPermission),
    )}::text[], ${p(groups.map((g) => g.confidentiality))}::text[], ${p(
      groups.map((g) => g.signed),
    )}::boolean[]))`,
  );
  if (query.modules?.length) where.push(`e.source_module::text = ANY(${p(query.modules)}::text[])`);
  if (query.types?.length) where.push(`e.doc_type = ANY(${p(query.types)}::text[])`);
  if (query.status?.length) where.push(`e.status = ANY(${p(query.status)}::text[])`);
  if (query.productIds?.length) where.push(`e.product_ids && ${p(query.productIds)}::uuid[]`);
  if (query.dins?.length) where.push(`e.dins && ${p(query.dins)}::text[]`);
  const lang = query.language && query.language !== 'auto' ? query.language : undefined;
  if (lang) where.push(`e.language::text IN (${p(lang)}, 'bilingual')`);
  if (query.from) where.push(`e.occurred_at >= ${p(query.from)}::timestamptz`);
  if (query.to) where.push(`e.occurred_at <= ${p(query.to)}::timestamptz`);
  const q = query.q?.trim();
  if (!q) return { where: where.join(' AND '), params, rank: '0::float8', headlineQuery: null };
  const qp = p(q);
  const prefix = prefixTsQuery(q);
  const pp = prefix === null ? null : p(prefix);
  // Mots entiers (syntaxe `websearch`) ou, sans syntaxe avancée, préfixes de chaque mot.
  const tsq = (cfg: string) =>
    pp === null
      ? `websearch_to_tsquery('${cfg}'::regconfig, ${qp})`
      : `(websearch_to_tsquery('${cfg}'::regconfig, ${qp}) || to_tsquery('${cfg}'::regconfig, ${pp}))`;
  const fr = tsq('biovigil_fr');
  const en = tsq('biovigil_en');
  if (lang === 'fr') {
    where.push(`e.tsv_fr @@ ${fr}`);
    return {
      where: where.join(' AND '),
      params,
      rank: `ts_rank(e.tsv_fr, ${fr})`,
      headlineQuery: fr,
    };
  }
  if (lang === 'en') {
    where.push(`e.tsv_en @@ ${en}`);
    return {
      where: where.join(' AND '),
      params,
      rank: `ts_rank(e.tsv_en, ${en})`,
      headlineQuery: en,
    };
  }
  where.push(`(e.tsv_fr @@ ${fr} OR e.tsv_en @@ ${en})`);
  return {
    where: where.join(' AND '),
    params,
    rank: `GREATEST(ts_rank(e.tsv_fr, ${fr}), ts_rank(e.tsv_en, ${en}))`,
    headlineQuery: `(CASE WHEN e.language = 'en' THEN ${en} ELSE ${fr} END)`,
  };
}

function orderBy(sort: SearchQuery['sort'], hasText: boolean): string {
  const s = sort ?? (hasText ? 'relevance' : 'date_desc');
  if (s === 'date_asc') return 'e.occurred_at ASC NULLS LAST, e.id ASC';
  if (s === 'date_desc') return 'e.occurred_at DESC NULLS LAST, e.id DESC';
  return 'score DESC, e.occurred_at DESC NULLS LAST, e.id DESC';
}

/** Service de recherche sur PostgreSQL. */
export class PrismaSearchService implements SearchService {
  private groupsCache: { at: number; groups: AccessGroup[]; keys: Set<string> } | undefined;

  constructor(private readonly deps: PrismaSearchServiceDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private client(ctx: { tx?: unknown }): Tx | PrismaClient {
    return (ctx.tx as Tx | undefined) ?? this.deps.db;
  }

  /** Upsert idempotent d'une entrée (une entrée retirée est rétablie). */
  async index(ctx: RequestContext, input: SearchIndexInput): Promise<void> {
    const parsed = searchIndexInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.validation', {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
    }
    const v = parsed.data;
    const data = {
      title: v.title,
      body: v.body,
      language: v.language,
      productIds: v.productIds ?? [],
      dins: v.dins ?? [],
      docType: v.docType ?? null,
      status: v.status ?? null,
      confidentiality: v.confidentiality,
      requiredPermission: v.requiredPermission,
      occurredAt: v.occurredAt ? new Date(v.occurredAt) : null,
      urlPath: v.urlPath,
      deletedAt: null,
    };
    await this.client(ctx).searchEntry.upsert({
      where: {
        sourceModule_sourceType_sourceId: {
          sourceModule: v.source.module,
          sourceType: v.source.type,
          sourceId: v.source.id,
        },
      },
      create: {
        sourceModule: v.source.module,
        sourceType: v.source.type,
        sourceId: v.source.id,
        ...data,
      },
      update: data,
    });
    const key = groupKey({
      requiredPermission: v.requiredPermission,
      confidentiality: v.confidentiality,
      signed: v.status === 'signed',
    });
    if (this.groupsCache && !this.groupsCache.keys.has(key)) this.groupsCache = undefined;
  }

  /** Retire une entrée (retrait logique, l'entrée n'est plus jamais renvoyée). */
  async remove(ctx: RequestContext, source: EntityRef): Promise<void> {
    await this.client(ctx).searchEntry.updateMany({
      where: { sourceModule: source.module, sourceType: source.type, sourceId: source.id },
      data: { deletedAt: this.now() },
    });
  }

  /** Groupes d'accès présents dans l'index (mis en cache). */
  async groups(): Promise<AccessGroup[]> {
    const ttl = this.deps.groupsTtlMs ?? 30_000;
    const t = Date.now();
    if (this.groupsCache && t - this.groupsCache.at < ttl) return this.groupsCache.groups;
    const rows = await this.deps.db.$queryRawUnsafe<
      { required_permission: string; confidentiality: string; signed: boolean }[]
    >(
      `SELECT DISTINCT required_permission, confidentiality::text AS confidentiality,
              COALESCE(status = 'signed', false) AS signed
         FROM search_entries WHERE deleted_at IS NULL`,
    );
    const groups = rows.map((r) => ({
      requiredPermission: r.required_permission,
      confidentiality: r.confidentiality as AccessGroup['confidentiality'],
      signed: r.signed,
    }));
    this.groupsCache = { at: t, groups, keys: new Set(groups.map(groupKey)) };
    return groups;
  }

  /** Oublie le cache des groupes (réindexation, tests). */
  invalidate(): void {
    this.groupsCache = undefined;
  }

  async search(
    ctx: RequestContext,
    query: SearchQuery,
    page: PageRequest = {},
  ): Promise<SearchResult> {
    await this.deps.authz.assert(ctx, SEARCH_PERMISSION);
    const parsed = searchQuerySchema.safeParse(query);
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'errors.validation');
    const q = parsed.data;
    const limit = Math.min(Math.max(page.limit ?? DEFAULT_SEARCH_LIMIT, 1), MAX_PAGE_LIMIT);
    const offset = decodeOffset(page.cursor);
    const allowed = await allowedGroups(this.deps.authz, ctx, await this.groups());
    const empty: SearchResult = {
      items: [],
      total: 0,
      facets: Object.fromEntries(FACET_KEYS.map((k) => [k, []])),
    };
    if (allowed.length === 0) return empty;
    const levels = new Map(allowed.map((g) => [groupKey(g), g.level]));
    const c = compileQuery(q, allowed);
    const headline = c.headlineQuery
      ? `ts_headline(CASE WHEN e.language = 'en' THEN 'biovigil_en'::regconfig ELSE 'biovigil_fr'::regconfig END, left(e.body, 20000), ${c.headlineQuery}, '${HEADLINE_OPTIONS}')`
      : `left(e.body, 240)`;
    const pageParams = [...c.params, limit + 1, offset];
    const rows = await this.deps.db.$queryRawUnsafe<Row[]>(
      `WITH page AS (
         SELECT e.id, ${c.rank}::float8 AS score
           FROM search_entries e
          WHERE ${c.where}
          ORDER BY ${orderBy(q.sort, Boolean(c.headlineQuery)).replace(/^score/, `${c.rank}`)}
          LIMIT $${c.params.length + 1} OFFSET $${c.params.length + 2}
       )
       SELECT e.source_module::text AS source_module, e.source_type, e.source_id::text AS source_id,
              e.title, ${headline} AS snippet, page.score, e.doc_type, e.status, e.occurred_at,
              e.url_path, e.required_permission, e.confidentiality::text AS confidentiality,
              COALESCE(e.status = 'signed', false) AS signed
         FROM page JOIN search_entries e ON e.id = page.id
        ORDER BY ${orderBy(q.sort, Boolean(c.headlineQuery)).replace(/^score/, 'page.score')}`,
      ...pageParams,
    );
    const facetRows = await this.deps.db.$queryRawUnsafe<
      {
        module: string | null;
        doc_type: string | null;
        status: string | null;
        language: string | null;
        g: number;
        n: bigint;
      }[]
    >(
      `SELECT e.source_module::text AS module, e.doc_type, e.status, e.language::text AS language,
              GROUPING(e.source_module, e.doc_type, e.status, e.language)::int AS g, count(*) AS n
         FROM search_entries e
        WHERE ${c.where}
        GROUP BY GROUPING SETS ((e.source_module), (e.doc_type), (e.status), (e.language))`,
      ...c.params,
    );
    const buckets: Record<(typeof FACET_KEYS)[number], { value: string; count: number }[]> = {
      module: [],
      docType: [],
      status: [],
      language: [],
    };
    let total = 0;
    for (const r of facetRows) {
      const count = Number(r.n);
      // Bits de GROUPING : module = 8, doc_type = 4, status = 2, language = 1 (1 = agrégé).
      if (r.g === 7 && r.module) {
        buckets.module.push({ value: r.module, count });
        total += count;
      } else if (r.g === 11 && r.doc_type) buckets.docType.push({ value: r.doc_type, count });
      else if (r.g === 13 && r.status) buckets.status.push({ value: r.status, count });
      else if (r.g === 14 && r.language) buckets.language.push({ value: r.language, count });
    }
    for (const k of FACET_KEYS) {
      buckets[k].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    }
    const facets: SearchFacets = buckets;
    const items: SearchHit[] = rows.slice(0, limit).map((r) => {
      const level = levels.get(
        groupKey({
          requiredPermission: r.required_permission,
          confidentiality: r.confidentiality as AccessGroup['confidentiality'],
          signed: r.signed,
        }),
      );
      const snippet =
        level === 'full'
          ? c.headlineQuery
            ? safeSnippet(r.snippet ?? '')
            : escapeHtml(r.snippet ?? '')
          : '';
      return {
        source: {
          module: r.source_module as EntityRef['module'],
          type: r.source_type,
          id: r.source_id as UUID,
        },
        title: r.title,
        snippet,
        score: Number(r.score),
        ...(r.doc_type ? { docType: r.doc_type } : {}),
        ...(r.status ? { status: r.status } : {}),
        ...(r.occurred_at ? { occurredAt: r.occurred_at.toISOString().replace('.000Z', 'Z') } : {}),
        urlPath: r.url_path,
      };
    });
    return {
      items,
      total,
      facets,
      ...(rows.length > limit ? { nextCursor: encodeOffset(offset + limit) } : {}),
    };
  }

  async saveSearch(
    ctx: RequestContext,
    name: string,
    query: SearchQuery,
    shared = false,
  ): Promise<{ id: UUID }> {
    await this.deps.authz.assert(ctx, SEARCH_PERMISSION);
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 200) {
      throw new BiovigilError('VALIDATION', 'errors.search.saved_name_invalid');
    }
    const q = searchQuerySchema.parse(query);
    const row = await this.deps.db.savedSearch.create({
      data: {
        ownerId: ctx.actor.id,
        name: trimmed,
        query: q as Prisma.InputJsonValue,
        shared,
      },
    });
    return { id: row.id as UUID };
  }

  /** Les recherches de l'acteur, puis celles partagées par d'autres. */
  async listSavedSearches(ctx: RequestContext): Promise<SavedSearchView[]> {
    await this.deps.authz.assert(ctx, SEARCH_PERMISSION);
    const rows = await this.deps.db.savedSearch.findMany({
      where: { OR: [{ ownerId: ctx.actor.id }, { shared: true }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    const mine = rows.filter((r) => r.ownerId === ctx.actor.id);
    const others = rows.filter((r) => r.ownerId !== ctx.actor.id);
    return [...mine, ...others].map((r) => ({
      id: r.id as UUID,
      name: r.name,
      query: searchQuerySchema.parse(r.query),
      shared: r.shared,
    }));
  }

  /** Supprime une recherche sauvegardée (son propriétaire seulement). */
  async deleteSavedSearch(ctx: RequestContext, id: UUID): Promise<void> {
    await this.deps.authz.assert(ctx, SEARCH_PERMISSION);
    const row = await this.deps.db.savedSearch.findUnique({ where: { id } });
    if (!row || (row.ownerId !== ctx.actor.id && !row.shared)) {
      throw new BiovigilError('NOT_FOUND', 'errors.not_found', { entity: 'saved_search' });
    }
    if (row.ownerId !== ctx.actor.id) {
      throw new BiovigilError('FORBIDDEN', 'errors.search.saved_not_owner');
    }
    await this.deps.db.savedSearch.delete({ where: { id } });
  }
}
