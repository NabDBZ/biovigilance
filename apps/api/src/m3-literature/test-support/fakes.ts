/**
 * Doublures de M3 pour les tests (données 100 % synthétiques) : trace des recherches
 * (`SearchRecordService`, DC-M3-03), M1 simulé (DC-M3-01 idempotent, DC-M3-02), dépôt documentaire
 * minimal (`TPL-M3-*`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type {
  Clock,
  CreateSearchRecordInput,
  EntityRef,
  JsonValue,
  ObjectStore,
  Page,
  RequestContext,
  SearchRecordService,
  SearchRecordView,
  TxClient,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import { createSearchRecordInputSchema } from '@biovigil/contracts';
import { m3ConsumedContracts } from '@biovigil/contracts/m3';
import {
  M1UnavailableError,
  type M1CaseSearchQuery,
  type M1CaseSearchResult,
  type M1LiteratureCaseBody,
  type M1LiteratureCaseResult,
  type M3M1Port,
} from '../adapters/m1/m1.port.js';
import { newId, type M3DocumentPort } from '../common/platform.js';

/** Ligne de la trace des recherches (avec le module et la référence détaillée). */
export interface StoredSearchRecord extends SearchRecordView {
  sourceModule: string;
  reviewerId?: UUID;
  detailRef?: EntityRef;
}

/** `SearchRecordService` en mémoire : ajout seulement, dans la transaction de l'appelant. */
export class InMemorySearchRecords implements SearchRecordService {
  readonly rows: StoredSearchRecord[] = [];

  constructor(
    private readonly clock: Clock,
    private readonly onRollback?: (tx: TxClient, fn: () => void) => void,
  ) {}

  async create(ctx: RequestContext & { tx: TxClient }, input: CreateSearchRecordInput) {
    const v = createSearchRecordInputSchema.parse(input);
    const row: StoredSearchRecord = {
      id: newId(this.clock),
      source: v.source,
      sourceModule: v.sourceModule,
      query: v.query,
      runAt: v.runAt as never,
      resultsCount: v.resultsCount,
      ...(v.evidenceDocumentId ? { evidenceDocumentId: v.evidenceDocumentId as UUID } : {}),
      ...(v.reviewerId ? { reviewerId: v.reviewerId as UUID } : {}),
      ...(v.detailRef ? { detailRef: v.detailRef as EntityRef } : {}),
    };
    this.rows.push(row);
    this.onRollback?.(ctx.tx, () => {
      const i = this.rows.indexOf(row);
      if (i >= 0) this.rows.splice(i, 1);
    });
    return { id: row.id };
  }

  async list(): Promise<Page<SearchRecordView>> {
    return { items: this.rows.map((r) => ({ ...r })), total: this.rows.length } as never;
  }

  get(id: UUID): StoredSearchRecord | undefined {
    return this.rows.find((r) => r.id === id);
  }
}

/** M1 simulé (DC-M3-01 idempotent sur `m3OutcomeId`, DC-M3-02). */
export class FakeM1 implements M3M1Port {
  /** Appels reçus (corps validés par le contrat M1). */
  readonly calls: M1LiteratureCaseBody[] = [];
  /** Cas déjà présents (recherche par PMID ou DOI). */
  readonly existing: {
    pmid?: string;
    doi?: string;
    caseId: UUID;
    caseNumber: string;
    literaturePatientIndex: string;
  }[] = [];
  /** Nombre d'appels à faire échouer (M1 indisponible). */
  failNext = 0;
  /** Statut renvoyé (`duplicate_review` : pas de `caseId`). */
  nextStatus: 'created' | 'followup_linked' | 'duplicate_review' = 'created';
  private readonly byOutcome = new Map<string, M1LiteratureCaseResult>();
  private seq = 0;

  constructor(private readonly clock: Clock) {}

  async createCaseFromLiterature(_ctx: RequestContext, body: M1LiteratureCaseBody) {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new M1UnavailableError('m1.unavailable');
    }
    const parsed = m3ConsumedContracts.fromLiterature.body.parse(body);
    const known = this.byOutcome.get(parsed.m3OutcomeId);
    if (known) return known;
    this.calls.push(parsed);
    this.seq += 1;
    const n = String(this.seq).padStart(6, '0');
    const year = this.clock.now().getUTCFullYear();
    const result = m3ConsumedContracts.fromLiterature.result.parse({
      intakeId: newId(this.clock),
      intakeNumber: `BIO-INT-${year}-${n}`,
      ...(this.nextStatus === 'duplicate_review'
        ? {}
        : { caseId: newId(this.clock), caseNumber: `BIO-ICSR-${year}-${n}` }),
      status: this.nextStatus,
    });
    this.byOutcome.set(parsed.m3OutcomeId, result);
    return result;
  }

  async searchCases(_ctx: RequestContext, query: M1CaseSearchQuery): Promise<M1CaseSearchResult> {
    return this.existing
      .filter((c) => (query.pmid && c.pmid === query.pmid) || (query.doi && c.doi === query.doi))
      .map(({ caseId, caseNumber, literaturePatientIndex }) => ({
        caseId,
        caseNumber,
        literaturePatientIndex,
      }));
  }
}

/** Document publié en mémoire. */
export interface PublishedDocument {
  documentId: UUID;
  versionId: UUID;
  template: string;
  title: string;
  language: string;
  content: Record<string, JsonValue>;
  entity: EntityRef;
  fileId: UUID;
  sha256: string;
}

/** Dépôt documentaire minimal : rendu JSON déposé dans le stockage WORM en mémoire. */
export class InMemoryDocumentPort implements M3DocumentPort {
  readonly published: PublishedDocument[] = [];

  constructor(
    private readonly clock: Clock,
    private readonly storage: ObjectStore,
  ) {}

  async publish(ctx: TxRequestContext, input: Parameters<M3DocumentPort['publish']>[1]) {
    const bytes = new TextEncoder().encode(JSON.stringify(input.content));
    const stored = await this.storage.put(ctx, {
      bytes,
      mime: 'application/json',
      filename: `${input.template}.json`,
    });
    const doc: PublishedDocument = {
      ...input,
      documentId: newId(this.clock),
      versionId: newId(this.clock),
      fileId: stored.fileId,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    this.published.push(doc);
    return { documentId: doc.documentId, versionId: doc.versionId };
  }
}
