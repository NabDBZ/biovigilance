/**
 * Trace des recherches réglementaires (`search_records`, DC-M3-03, CR-M5-02) :
 * `PrismaSearchRecordService` (contrat `SearchRecordService`) publié sous
 * `CORE_SERVICE_TOKENS.searchRecords`. Ajout seulement : aucune modification ni suppression ;
 * chaque création est auditée dans la transaction de l'appelant (exécution de veille M3, ingestion
 * M5…). Lecture paginée par curseur (permission `core.search.use`).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  createSearchRecordInputSchema,
  type AuditService,
  type AuthzService,
  type CreateSearchRecordInput,
  type IsoInstant,
  type Page,
  type PageRequest,
  type RequestContext,
  type SearchRecordFilter,
  type SearchRecordService,
  type SearchRecordView,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';

/** Type d'entité d'audit d'une trace de recherche. */
export const SEARCH_RECORD_ENTITY_TYPE = 'search_record';

type Tx = Prisma.TransactionClient;
const isTx = (tx: unknown): tx is Tx =>
  Boolean(tx && typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function');

const encode = (row: { runAt: Date; id: string }) =>
  Buffer.from(`${row.runAt.toISOString()}|${row.id}`).toString('base64url');
function decode(cursor: string): { runAt: Date; id: string } {
  const [at, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const runAt = new Date(at ?? '');
  if (!id || Number.isNaN(runAt.getTime())) {
    throw new BiovigilError('VALIDATION', 'errors.pagination.cursor');
  }
  return { runAt, id };
}

/** Dépendances. */
export interface SearchRecordServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  authz: AuthzService;
}

/** Trace des recherches sur PostgreSQL. */
export class PrismaSearchRecordService implements SearchRecordService {
  constructor(private readonly deps: SearchRecordServiceDeps) {}

  async create(
    ctx: RequestContext & { tx: TxClient },
    raw: CreateSearchRecordInput,
  ): Promise<{ id: UUID }> {
    const parsed = createSearchRecordInputSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.search_records.invalid_input', {
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
      });
    }
    const input = parsed.data;
    // Un module n'écrit que sa propre trace (le compte de service ou l'utilisateur de ce module).
    if (!isTx(ctx.tx)) {
      throw new BiovigilError('INVALID_STATE', 'errors.search_records.transaction_required');
    }
    const row = await ctx.tx.searchRecord.create({
      data: {
        source: input.source,
        sourceModule: input.sourceModule,
        query: input.query,
        runAt: new Date(input.runAt),
        resultsCount: input.resultsCount,
        reviewerId: input.reviewerId ?? null,
        evidenceDocumentId: input.evidenceDocumentId ?? null,
        ...(input.detailRef ? { detailRef: input.detailRef as Prisma.InputJsonValue } : {}),
      },
      select: { id: true },
    });
    await this.deps.audit.record(ctx, {
      action: 'create',
      entity: { module: 'm0', type: SEARCH_RECORD_ENTITY_TYPE, id: row.id as UUID },
      after: {
        source: input.source,
        sourceModule: input.sourceModule,
        runAt: input.runAt,
        resultsCount: input.resultsCount,
        reviewerId: input.reviewerId ?? null,
        evidenceDocumentId: input.evidenceDocumentId ?? null,
        detailRef: input.detailRef ?? null,
      },
    });
    return { id: row.id as UUID };
  }

  async list(
    ctx: RequestContext,
    filter: SearchRecordFilter,
    page: PageRequest,
  ): Promise<Page<SearchRecordView>> {
    await this.deps.authz.assert(ctx, 'core.search.use');
    const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
    const after = page.cursor ? decode(page.cursor) : undefined;
    const where: Prisma.SearchRecordWhereInput = {
      ...(filter.source?.length ? { source: { in: filter.source } } : {}),
      ...(filter.sourceModule ? { sourceModule: filter.sourceModule } : {}),
      ...(filter.from || filter.to
        ? {
            runAt: {
              ...(filter.from ? { gte: new Date(filter.from) } : {}),
              ...(filter.to ? { lte: new Date(filter.to) } : {}),
            },
          }
        : {}),
      ...(after
        ? {
            OR: [{ runAt: { lt: after.runAt } }, { runAt: after.runAt, id: { lt: after.id } }],
          }
        : {}),
    };
    const rows = await this.deps.db.searchRecord.findMany({
      where,
      orderBy: [{ runAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit).map((r) => ({
      id: r.id as UUID,
      source: r.source,
      query: r.query,
      runAt: r.runAt.toISOString() as IsoInstant,
      resultsCount: r.resultsCount,
      ...(r.evidenceDocumentId ? { evidenceDocumentId: r.evidenceDocumentId as UUID } : {}),
    }));
    const last = rows[limit - 1];
    return {
      items,
      ...(rows.length > limit && last ? { nextCursor: encode(last) } : {}),
    };
  }
}
