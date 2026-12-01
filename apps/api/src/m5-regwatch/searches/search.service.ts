/**
 * Registre des recherches (lot M5-08 ; P7, §5.1 `M5SearchRecordDetail`, `M5SearchResultItem` ;
 * REQ-M5-027).
 *
 * - Chaque recherche (connecteur, manuelle, import) est un `SearchRecord` de M0 (ajout seulement)
 *   et un détail M5 : requête, date, auteur ou connecteur, résultat, éléments, preuves.
 * - **Preuves** : fichiers déposés dans le stockage WORM de M0 ; leur SHA-256 est consigné à
 *   l'enregistrement et **revérifié à chaque lecture** (`HASH_MISMATCH` sinon).
 * - **Liens** : une recherche est liée à la décision qu'elle fonde (audit `link`) ; un lien vers
 *   un fait de référence ouvre l'échéance `M5_FACT_REVALIDATION_90D` (jour 0 = la recherche).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext, SearchRecordSource, UUID } from '@biovigil/contracts';
import {
  m5SearchCreateBodySchema,
  m5SearchLinkBodySchema,
  m5SearchListQuerySchema,
  regwatchSearchRecorded,
} from '@biovigil/contracts/m5';
import { dayToDate, torontoDay } from '../common/dates.js';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { M5Store, SearchRecordDetailRow, SearchResultItemRow } from '../store/store.js';

/** Correspondance `sourceDetail` → source de `SearchRecord` (M0). */
const SOURCE_OF: Record<string, SearchRecordSource> = {
  bdpp_api: 'bdpp',
  bdpp_web: 'bdpp',
  bdpp_extract: 'bdpp',
  noc: 'noc',
  gsur: 'gsur',
  patent: 'patent_register',
  rdi: 'data_protection',
  shortages: 'shortages',
  recalls: 'recalls',
  gazette: 'gazette',
  hc_web: 'regulatory_web',
  justice: 'regulatory_web',
  ramq: 'ramq',
  inesss: 'inesss',
  pcpa: 'pcpa',
  legisquebec: 'regulatory_web',
  cv_extract: 'cv_database',
  internal_file: 'internal_document',
};

/** Source de `SearchRecord` d'un `sourceDetail` (défaut `web`). */
export function searchSourceOf(sourceDetail: string): SearchRecordSource {
  return SOURCE_OF[sourceDetail] ?? 'web';
}

interface Evidence {
  fileId: string;
  sha256: string;
}

const VERDICT_OUT: Record<string, 'confirmed' | 'to_correct' | 'unverifiable'> = {
  confirmed: 'confirmed',
  to_correct: 'to_correct',
  unverifiable: 'unverifiable',
  CONFIRMÉ: 'confirmed',
  'À CORRIGER': 'to_correct',
  'NON VÉRIFIABLE': 'unverifiable',
};

/** Service du registre des recherches. */
export class SearchService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
  ) {}

  private async evidenceOf(d: SearchRecordDetailRow): Promise<Evidence[]> {
    const params = d.queryParams as { evidence?: Evidence[] } | null;
    return params?.evidence ?? [];
  }

  private async sha256Of(ctx: RequestContext, fileId: string): Promise<string> {
    const f = await this.p.storage.get(ctx, fileId as UUID);
    const hash = createHash('sha256');
    const reader = f.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value as Uint8Array);
    }
    return hash.digest('hex');
  }

  /** Vue (contrat `m5SearchSchema`), preuves revérifiées. */
  private async view(ctx: RequestContext, d: SearchRecordDetailRow) {
    for (const e of await this.evidenceOf(d)) {
      const actual = await this.sha256Of(ctx, e.fileId);
      if (actual !== e.sha256) {
        fail('HASH_MISMATCH', 'search_evidence_hash_mismatch', {
          searchRecordId: d.searchRecordId,
        });
      }
    }
    const items = (await this.store.searchItems.list({ detailId: d.id }))
      .sort((a, b) => a.rank - b.rank)
      .map((i) => ({
        rank: i.rank,
        externalRef: i.externalRef,
        title: i.title,
        facts: (i.facts as Record<string, string> | null) ?? {},
        ...(i.verdict && VERDICT_OUT[i.verdict] ? { verdict: VERDICT_OUT[i.verdict] } : {}),
      }));
    return {
      searchRecordId: d.searchRecordId,
      sourceDetail: d.sourceDetail,
      queryText: d.queryText,
      endpointUrl: d.endpointUrl,
      performedBy: d.performedBy,
      performedAt: d.performedAt.toISOString(),
      responseSha256: d.responseSha256,
      resultSummary: d.resultSummary,
      conclusion: d.conclusion,
      legacy: d.legacy,
      verification: d.verification,
      items,
    };
  }

  async list(ctx: RequestContext, query: unknown = {}) {
    const q = parseInput(m5SearchListQuerySchema, query);
    await read(this.p, ctx, 'm5.watch.read');
    const from = q.from ? dayToDate(q.from) : undefined;
    const to = q.to ? new Date(dayToDate(q.to).getTime() + 86_400_000) : undefined;
    const needle = q.q?.toLowerCase();
    const rows = (
      await this.store.searchDetails.list(q.sourceDetail ? { sourceDetail: q.sourceDetail } : {})
    )
      .filter((d) => !from || d.performedAt >= from)
      .filter((d) => !to || d.performedAt < to)
      .filter(
        (d) =>
          !needle ||
          `${d.queryText} ${d.resultSummary} ${d.conclusion ?? ''}`.toLowerCase().includes(needle),
      )
      .sort((a, b) => b.performedAt.getTime() - a.performedAt.getTime());
    const limit = q.limit ?? 50;
    const out = [];
    for (const d of rows.slice(0, limit)) out.push(await this.view(ctx, d));
    return { items: out, total: rows.length };
  }

  async get(ctx: RequestContext, searchRecordId: string) {
    await read(this.p, ctx, 'm5.watch.read');
    const d = (await this.store.searchDetails.list({ searchRecordId }))[0];
    if (!d) fail('NOT_FOUND', 'search_not_found', { id: searchRecordId });
    return this.view(ctx, d);
  }

  /** Recherche manuelle avec preuves (fichiers déposés par M0). */
  async create(ctx: RequestContext, body: unknown) {
    const b = parseInput(m5SearchCreateBodySchema, body);
    await this.p.authz.assert(ctx, 'm5.search.record');
    const evidence: Evidence[] = [];
    for (const fileId of b.attachmentFileIds) {
      evidence.push({ fileId, sha256: await this.sha256Of(ctx, fileId) });
    }
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const now = this.p.clock.now();
      const detailId = newId(this.p.clock);
      const { id: searchRecordId } = await this.p.searchRecords.create(tctx, {
        source: searchSourceOf(b.sourceDetail),
        sourceModule: 'm5',
        query: b.queryText,
        runAt: now.toISOString(),
        resultsCount: b.items.length,
        detailRef: m5Ref('search', detailId),
      });
      const responseSha256 = evidence.length
        ? evidence.length === 1
          ? (evidence[0]?.sha256 ?? null)
          : createHash('sha256')
              .update(evidence.map((e) => e.sha256).join('\n'))
              .digest('hex')
        : null;
      const detail: SearchRecordDetailRow = {
        id: detailId,
        searchRecordId,
        sourceDetail: b.sourceDetail,
        queryText: b.queryText,
        queryParams: evidence.length ? ({ evidence } as never) : null,
        endpointUrl: b.endpointUrl ?? null,
        performedBy: 'user',
        performedAt: now,
        responseSha256,
        responseObjectKey: evidence[0] ? `file:${evidence[0].fileId}` : null,
        resultSummary: b.resultSummary,
        conclusion: b.conclusion ?? null,
        legacy: false,
        importedFrom: null,
        importedSha256: null,
        verification: evidence.length ? 'confirmed' : 'to_confirm',
      };
      await this.store.searchDetails.save(tctx, detail);
      for (const it of b.items) {
        const item: SearchResultItemRow = {
          id: newId(this.p.clock),
          detailId,
          rank: it.rank,
          externalRef: it.externalRef,
          title: it.title,
          facts: it.facts,
          verdict: it.verdict ?? null,
        };
        await this.store.searchItems.save(tctx, item);
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: m5Ref('search', detailId),
        after: {
          searchRecordId,
          sourceDetail: b.sourceDetail,
          items: b.items.length,
          evidence: evidence.map((e) => e.sha256),
        },
      });
      await publish(this.p, tctx, regwatchSearchRecorded, {
        searchRecordId: searchRecordId as UUID,
        sourceDetail: b.sourceDetail,
        performedBy: 'user',
      });
      return this.viewUnchecked(detail, b.items);
    });
  }

  private viewUnchecked(d: SearchRecordDetailRow, items: unknown[]) {
    return {
      searchRecordId: d.searchRecordId,
      sourceDetail: d.sourceDetail,
      queryText: d.queryText,
      endpointUrl: d.endpointUrl,
      performedBy: d.performedBy,
      performedAt: d.performedAt.toISOString(),
      responseSha256: d.responseSha256,
      resultSummary: d.resultSummary,
      conclusion: d.conclusion,
      legacy: d.legacy,
      verification: d.verification,
      items: items as never[],
    };
  }

  /** Lie une recherche à la décision qu'elle fonde. */
  async link(ctx: RequestContext, searchRecordId: string, body: unknown): Promise<void> {
    const b = parseInput(m5SearchLinkBodySchema, body);
    await write(this.p, ctx, 'm5.search.record', undefined, async (tctx) => {
      const d = (await this.store.searchDetails.list({ searchRecordId }))[0];
      if (!d) fail('NOT_FOUND', 'search_not_found', { id: searchRecordId });
      await audit(this.p, tctx, {
        action: 'link',
        entity: m5Ref('search', d.id),
        after: { searchRecordId, entityType: b.entityType, entityId: b.entityId },
      });
      if (b.entityType === 'reference_fact') {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M5_FACT_REVALIDATION_90D',
          entity: m5Ref('reference_fact', b.entityId),
          day0: torontoDay(d.performedAt),
          day0Evidence: { note: 'Vérification du fait de référence (recherche liée)' },
        });
      }
    });
  }
}
