/**
 * `SearchRecordService` en mémoire (DC-M3-03) : ajout seulement, audité, dans la transaction de
 * l'appelant. Sert au banc d'essai de M5 et au montage de démonstration tant que M0 n'expose pas
 * de jeton `CORE_SERVICE_TOKENS.searchRecords` (demande de contrat `2026-11-29-m5-search-records`).
 *
 * @packageDocumentation
 */
import {
  createSearchRecordInputSchema,
  type AuditService,
  type Clock,
  type CreateSearchRecordInput,
  type Page,
  type PageRequest,
  type RequestContext,
  type SearchRecordFilter,
  type SearchRecordService,
  type SearchRecordView,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { newId, parseInput } from '../common/platform.js';

/** Ligne enregistrée (avec module et détail). */
export interface StoredSearchRecord extends SearchRecordView {
  sourceModule: string;
  detailRef?: CreateSearchRecordInput['detailRef'];
}

/** Trace des recherches en mémoire. */
export class InMemorySearchRecordService implements SearchRecordService {
  readonly rows: StoredSearchRecord[] = [];

  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly onRollback?: (tx: TxClient, fn: () => void) => void,
  ) {}

  async create(ctx: TxRequestContext, input: CreateSearchRecordInput): Promise<{ id: UUID }> {
    const v = parseInput(createSearchRecordInputSchema, input);
    const id = newId(this.clock);
    const row: StoredSearchRecord = {
      id,
      source: v.source,
      query: v.query,
      runAt: v.runAt,
      resultsCount: v.resultsCount,
      sourceModule: v.sourceModule,
      ...(v.evidenceDocumentId ? { evidenceDocumentId: v.evidenceDocumentId } : {}),
      ...(v.detailRef ? { detailRef: v.detailRef } : {}),
    };
    this.rows.push(row);
    this.onRollback?.(ctx.tx, () => {
      const i = this.rows.indexOf(row);
      if (i >= 0) this.rows.splice(i, 1);
    });
    await this.audit.record(ctx, {
      action: 'create',
      entity: { module: 'm0', type: 'search_record', id },
      after: { source: v.source, sourceModule: v.sourceModule, resultsCount: v.resultsCount },
    });
    return { id };
  }

  async list(
    _ctx: RequestContext,
    filter: SearchRecordFilter,
    page: PageRequest,
  ): Promise<Page<SearchRecordView>> {
    const items = this.rows.filter(
      (r) =>
        (!filter.source || filter.source.includes(r.source)) &&
        (!filter.sourceModule || r.sourceModule === filter.sourceModule) &&
        (!filter.from || r.runAt >= filter.from) &&
        (!filter.to || r.runAt <= filter.to),
    );
    const limit = page.limit ?? 50;
    const start = page.cursor ? Number(page.cursor) : 0;
    const slice = items.slice(start, start + limit).map((r) => ({
      id: r.id,
      source: r.source,
      query: r.query,
      runAt: r.runAt,
      resultsCount: r.resultsCount,
      ...(r.evidenceDocumentId ? { evidenceDocumentId: r.evidenceDocumentId } : {}),
    }));
    return {
      items: slice,
      total: items.length,
      ...(start + limit < items.length ? { nextCursor: String(start + limit) } : {}),
    };
  }
}
