/**
 * Simulacre en mémoire d'`ImportService` (M0 §3.3, §7.1.7, §10.5) : lot `draft` → `review` →
 * `completed`. Les fichiers ajoutés doivent exister dans le stockage du cœur ; un fichier déjà
 * présent dans le lot (même SHA-256) est marqué `duplicate`. Chaque item est confirmé (document
 * créé, `core.import.item_confirmed`) ou exclu (motif). La clôture produit le procès-verbal de
 * transfert à signer ; le lot ne passe à `completed` qu'une fois ce procès-verbal signé
 * ({@link InMemoryImportService.completeBatch}, `core.import.batch_completed`).
 *
 * @packageDocumentation
 */
import {
  confirmImportItemInputSchema,
  coreImportBatchCompleted,
  coreImportItemConfirmed,
  IMPORT_ITEM_STATUSES,
  type ConfirmImportItemInput,
  type DocumentLinkRole,
  type ImportBatchStatus,
  type ImportItemStatus,
  type ImportService,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  fail,
  m0Ref,
  parseOrFail,
  requirePermission,
  requireReason,
  resolveKit,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';
import type { InMemoryDocumentService } from '../documents/documents.js';

/** Item d'import. */
export interface ImportItemRecord {
  id: UUID;
  batchId: UUID;
  originalFilename: string;
  fileId: UUID;
  sha256: string;
  mime: string;
  status: ImportItemStatus;
  ocrApplied: boolean;
  piiSuspected: boolean;
  confirmedDocumentId?: UUID;
  originalStatus?: ConfirmImportItemInput['originalStatus'];
  exclusionReason?: string;
}

/** Lot d'import. */
export interface ImportBatchRecord {
  id: UUID;
  number: string;
  sourceDescription: string;
  procedureDocumentId?: UUID;
  status: ImportBatchStatus;
  itemIds: UUID[];
  createdAt: string;
  completedAt?: string;
  transferRecordDocumentId?: UUID;
}

/** Options du simulacre d'import. */
export interface InMemoryImportOptions extends BusinessMockOptions {
  documents: InMemoryDocumentService;
}

const LINK_ROLES: readonly string[] = ['subject', 'evidence', 'reference'];
const DONE: readonly ImportItemStatus[] = ['confirmed', 'excluded', 'duplicate'];

/** Simulacre d'`ImportService`. */
export class InMemoryImportService implements ImportService {
  readonly kit: BusinessKit;
  private readonly documents: InMemoryDocumentService;
  private readonly batches = new Map<UUID, ImportBatchRecord>();
  private readonly items = new Map<UUID, ImportItemRecord>();

  constructor(options: InMemoryImportOptions) {
    this.kit = resolveKit(options);
    this.documents = options.documents;
  }

  /** Item d'import (sans le motif d'exclusion ni le statut d'origine). */
  getItem(
    ctx: RequestContext,
    itemId: UUID,
  ): Omit<ImportItemRecord, 'originalStatus' | 'exclusionReason'> {
    requirePermission(ctx, 'core.import.review');
    const { originalStatus: _o, exclusionReason: _e, ...view } = this.requireItem(itemId);
    return { ...view };
  }

  /** Lot d'import (copie). */
  getBatch(batchId: UUID): ImportBatchRecord {
    const b = this.requireBatch(batchId);
    return { ...b, itemIds: [...b.itemIds] };
  }

  private requireBatch(id: UUID): ImportBatchRecord {
    const b = this.batches.get(id);
    if (!b) fail('NOT_FOUND', 'imports.errors.batch_not_found');
    return b;
  }

  private requireItem(id: UUID): ImportItemRecord {
    const i = this.items.get(id);
    if (!i) fail('NOT_FOUND', 'imports.errors.item_not_found');
    return i;
  }

  private requireOpen(b: ImportBatchRecord): void {
    if (b.status === 'completed' || b.status === 'cancelled') {
      fail('INVALID_STATE', 'imports.errors.batch_closed', { status: b.status });
    }
    if (b.transferRecordDocumentId) fail('INVALID_STATE', 'imports.errors.batch_closing');
  }

  async createBatch(
    ctx: RequestContext,
    input: { sourceDescription: string; procedureDocumentId?: UUID },
  ): Promise<{ batchId: UUID; number: string }> {
    requirePermission(ctx, 'core.import.run');
    const sourceDescription = requireReason(input.sourceDescription, 'sourceDescription');
    if (input.procedureDocumentId) this.documents.peek(input.procedureDocumentId);
    return this.kit.run(ctx, async (tctx) => {
      const batch: ImportBatchRecord = {
        id: this.kit.id(),
        number: this.kit.numbers.next('IMP'),
        sourceDescription,
        ...(input.procedureDocumentId ? { procedureDocumentId: input.procedureDocumentId } : {}),
        status: 'draft',
        itemIds: [],
        createdAt: this.kit.now(),
      };
      this.batches.set(batch.id, batch);
      this.kit.onRollback(tctx, () => this.batches.delete(batch.id));
      await this.kit.audit(tctx, {
        action: 'create',
        entity: m0Ref('import_batch', batch.id),
        after: { number: batch.number, status: batch.status },
      });
      return { batchId: batch.id, number: batch.number };
    });
  }

  async addFiles(
    ctx: RequestContext,
    batchId: UUID,
    fileIds: UUID[],
  ): Promise<{ itemIds: UUID[] }> {
    requirePermission(ctx, 'core.import.run');
    const b = this.requireBatch(batchId);
    this.requireOpen(b);
    if (fileIds.length === 0) fail('VALIDATION', 'imports.errors.no_files');
    const metas = fileIds.map((fileId) => {
      const head = this.kit.core.storage.head(fileId);
      if (!head) fail('NOT_FOUND', 'imports.errors.file_not_found', { fileId });
      return head;
    });
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, b);
      const seen = new Set(b.itemIds.map((id) => (this.items.get(id) as ImportItemRecord).sha256));
      const itemIds: UUID[] = [];
      for (const meta of metas) {
        const item: ImportItemRecord = {
          id: this.kit.id(),
          batchId,
          originalFilename: meta.filename,
          fileId: meta.fileId,
          sha256: meta.sha256,
          mime: meta.mime,
          status: seen.has(meta.sha256) ? 'duplicate' : 'needs_review',
          ocrApplied: false,
          piiSuspected: false,
        };
        seen.add(meta.sha256);
        this.items.set(item.id, item);
        this.kit.onRollback(tctx, () => this.items.delete(item.id));
        b.itemIds.push(item.id);
        itemIds.push(item.id);
      }
      b.status = 'review';
      await this.kit.audit(tctx, {
        action: 'import',
        entity: m0Ref('import_batch', batchId),
        after: { status: b.status },
        metadata: { added: itemIds.length },
      });
      return { itemIds };
    });
  }

  async confirmItem(
    ctx: RequestContext,
    itemId: UUID,
    input: ConfirmImportItemInput,
  ): Promise<{ documentId: UUID }> {
    const parsed = parseOrFail(confirmImportItemInputSchema, input);
    requirePermission(ctx, 'core.import.review');
    const item = this.requireItem(itemId);
    this.requireOpen(this.requireBatch(item.batchId));
    if (DONE.includes(item.status)) {
      fail('INVALID_STATE', 'imports.errors.item_done', { status: item.status });
    }
    return this.kit.run(ctx, async (tctx) => {
      const doc = await this.documents.create(tctx, {
        type: parsed.type,
        title: parsed.title,
        module: 'm0',
        language: parsed.language,
        confidentiality: parsed.confidentiality,
        classificationCode: parsed.classificationCode,
        links: parsed.links.map((l) => ({
          entity: l.entity,
          ...(l.role && LINK_ROLES.includes(l.role) ? { role: l.role as DocumentLinkRole } : {}),
        })),
        source: { kind: 'upload', fileId: item.fileId },
      });
      this.kit.stage(tctx, item);
      item.status = 'confirmed';
      item.confirmedDocumentId = doc.id;
      item.originalStatus = parsed.originalStatus;
      await this.kit.audit(tctx, {
        action: 'import',
        entity: m0Ref('import_item', itemId),
        before: { status: 'needs_review' },
        after: { status: 'confirmed', documentId: doc.id, originalStatus: parsed.originalStatus },
      });
      await this.kit.publish(tctx, coreImportItemConfirmed, {
        itemId,
        documentId: doc.id,
        links: parsed.links.map((l) => ({ ...l.entity })),
      });
      return { documentId: doc.id };
    });
  }

  async excludeItem(ctx: RequestContext, itemId: UUID, reason: string): Promise<void> {
    requirePermission(ctx, 'core.import.review');
    const why = requireReason(reason);
    const item = this.requireItem(itemId);
    this.requireOpen(this.requireBatch(item.batchId));
    if (item.status === 'confirmed' || item.status === 'excluded') {
      fail('INVALID_STATE', 'imports.errors.item_done', { status: item.status });
    }
    await this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, item);
      const before = item.status;
      item.status = 'excluded';
      item.exclusionReason = why;
      await this.kit.audit(tctx, {
        action: 'status_change',
        entity: m0Ref('import_item', itemId),
        before: { status: before },
        after: { status: 'excluded' },
        reason: why,
      });
    });
  }

  async closeBatch(
    ctx: RequestContext,
    batchId: UUID,
  ): Promise<{ transferRecordDocumentId: UUID }> {
    requirePermission(ctx, 'core.import.run');
    const b = this.requireBatch(batchId);
    this.requireOpen(b);
    const pending = b.itemIds.filter(
      (id) => !DONE.includes((this.items.get(id) as ImportItemRecord).status),
    );
    if (b.itemIds.length === 0 || pending.length > 0) {
      fail('INVALID_STATE', 'imports.errors.items_pending', { pending: pending.length });
    }
    return this.kit.run(ctx, async (tctx) => {
      const record = await this.documents.create(tctx, {
        type: 'validation_record',
        title: `Procès-verbal de transfert ${b.number}`,
        module: 'm0',
        language: 'fr',
        classificationCode: 'CORE-IMPORT',
        links: [{ entity: m0Ref('import_batch', batchId), role: 'subject' }],
        source: {
          kind: 'generated',
          tiptapJson: {
            type: 'doc',
            content: b.itemIds.map((id) => {
              const i = this.items.get(id) as ImportItemRecord;
              return {
                type: 'paragraph',
                attrs: { itemId: id, status: i.status, sha256: i.sha256 },
              };
            }),
          },
        },
      });
      this.kit.stage(tctx, b);
      b.transferRecordDocumentId = record.id;
      await this.kit.audit(tctx, {
        action: 'update',
        entity: m0Ref('import_batch', batchId),
        before: { transferRecordDocumentId: null },
        after: { transferRecordDocumentId: record.id },
        reason: 'closeBatch',
      });
      return { transferRecordDocumentId: record.id };
    });
  }

  /**
   * Termine le lot une fois le procès-verbal de transfert signé (M0 §3.3 : « PV de transfert
   * signé avant `completed` ») ; `INVALID_STATE` sinon. Hors contrat (déclenché par la signature
   * dans l'implémentation réelle).
   */
  async completeBatch(ctx: RequestContext, batchId: UUID): Promise<ImportBatchRecord> {
    requirePermission(ctx, 'core.import.run');
    const b = this.requireBatch(batchId);
    if (b.status === 'completed') return this.getBatch(batchId);
    if (!b.transferRecordDocumentId) fail('INVALID_STATE', 'imports.errors.batch_not_closed');
    const pv = this.documents.peek(b.transferRecordDocumentId);
    if (!pv.effectiveVersion) fail('INVALID_STATE', 'imports.errors.transfer_record_unsigned');
    const transferRecordDocumentId = b.transferRecordDocumentId;
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, b);
      b.status = 'completed';
      b.completedAt = this.kit.now();
      const counts = Object.fromEntries(
        IMPORT_ITEM_STATUSES.map((s) => [
          s,
          b.itemIds.filter((id) => this.items.get(id)?.status === s).length,
        ]),
      ) as Record<ImportItemStatus, number>;
      await this.kit.audit(tctx, {
        action: 'status_change',
        entity: m0Ref('import_batch', batchId),
        before: { status: 'review' },
        after: { status: 'completed' },
      });
      await this.kit.publish(tctx, coreImportBatchCompleted, {
        batchId,
        counts,
        transferRecordDocumentId,
      });
      return this.getBatch(batchId);
    });
  }
}
