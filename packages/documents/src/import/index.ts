/**
 * Import de la documentation antérieure (lots M0-36 à M0-39 ; REQ-M0-036, 038, 039, 050, 060) :
 * `PrismaImportService` (contrat `ImportService`) sur `import_batches` et `import_items`.
 *
 * - **Ingestion** : l'original déposé (`/files`, WORM) n'est jamais modifié ; SHA-256 vérifié ;
 *   doublon (même empreinte dans un autre lot) → `duplicate` lié à l'item d'origine ; antivirus ;
 *   ZIP décompressé de façon sûre et courriels EML décomposés en **items enfants** ; texte extrait
 *   (ou OCR, rendu dérivé) conservé à part ; langue ; PII suspectées ; suggestions.
 * - **Revue** : confirmation → document `imported` (version binaire de l'original, métadonnées
 *   d'import conservées), texte indexé seulement après confirmation ; exclusion motivée.
 * - **Clôture** : tous les items confirmés ou exclus ; **procès-verbal de transfert** (comptes et
 *   hachages) créé pour signature par l'AQ ; `core.import.batch_completed`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  confirmImportItemInputSchema,
  coreImportBatchCompleted,
  coreImportItemConfirmed,
  type AuditService,
  type AuthzService,
  type ConfirmImportItemInput,
  type EventBus,
  type ImportService,
  type ObjectStore,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { DocumentRepository } from '../repository/repository.js';
import { parseEml, type MsgParser } from './email/index.js';
import {
  EicarOnlyScanner,
  SimpleTextExtractor,
  mimeOf,
  safeUnzip,
  sha256Hex,
  type TextExtractor,
  type VirusScanner,
} from './ingest/index.js';
import { detectLanguage, type OcrEngine } from './ocr/index.js';
import { piiHeuristics, suggestLinks, type SuggestionSources } from './review/index.js';

export * from './ingest/index.js';
export * from './ocr/index.js';
export * from './email/index.js';
export * from './review/index.js';

/** Types d'entités audités. */
export const IMPORT_BATCH_ENTITY_TYPE = 'import_batch';
export const IMPORT_ITEM_ENTITY_TYPE = 'import_item';

/** Dépendances. */
export interface ImportServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  events: EventBus;
  authz: Pick<AuthzService, 'assert'>;
  store: ObjectStore;
  repository: DocumentRepository;
  scanner?: VirusScanner;
  extractor?: TextExtractor;
  ocr?: OcrEngine;
  msg?: MsgParser;
  now?: () => Date;
}

type Tx = Prisma.TransactionClient;
type ItemRow = Prisma.ImportItemGetPayload<object>;
const OCR_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/tiff'];

async function readAll(stream: ReadableStream): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as Uint8Array);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** Service d'import. */
export class PrismaImportService implements ImportService {
  private readonly scanner: VirusScanner;
  private readonly extractor: TextExtractor;

  constructor(private readonly deps: ImportServiceDeps) {
    this.scanner = deps.scanner ?? new EicarOnlyScanner();
    this.extractor = deps.extractor ?? new SimpleTextExtractor();
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private tx<T>(
    ctx: RequestContext,
    fn: (tx: Tx, tctx: RequestContext & { tx: TxClient }) => Promise<T>,
  ) {
    return this.deps.db.$transaction((tx) => fn(tx, { ...ctx, tx: tx as unknown as TxClient }), {
      timeout: 60_000,
    });
  }

  async createBatch(
    ctx: RequestContext,
    input: { sourceDescription: string; procedureDocumentId?: UUID },
  ): Promise<{ batchId: UUID; number: string }> {
    await this.deps.authz.assert(ctx, 'core.import.run');
    return this.tx(ctx, async (tx, tctx) => {
      const [num] = await tx.$queryRaw<{ n: string }[]>`SELECT biovigil_number('IMP') AS n`;
      const row = await tx.importBatch.create({
        data: {
          number: num?.n as string,
          sourceDescription: input.sourceDescription,
          procedureDocumentId: input.procedureDocumentId ?? null,
          startedBy: ctx.actor.id,
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: IMPORT_BATCH_ENTITY_TYPE, id: row.id as UUID },
        after: { number: row.number, sourceDescription: row.sourceDescription },
      });
      return { batchId: row.id as UUID, number: row.number };
    });
  }

  private async sources(): Promise<SuggestionSources> {
    const db = this.deps.db;
    const [presentations, products, substances, organizations] = await Promise.all([
      db.productPresentation.findMany({ select: { id: true, din: true, productId: true } }),
      db.product.findMany({ select: { id: true, brandName: true } }),
      db.substance.findMany({ select: { id: true, innFr: true, innEn: true } }),
      db.organization.findMany({ select: { id: true, legalName: true } }),
    ]);
    return { presentations, products, substances, organizations };
  }

  /** Ingère un fichier stocké (et ses enfants : entrées de ZIP, pièces jointes). */
  private async ingest(
    ctx: RequestContext,
    batchId: string,
    file: {
      fileId: string;
      bytes: Uint8Array;
      filename: string;
      mime: string;
      sha256: string;
      path?: string;
    },
    parentItemId: string | null,
    sources: SuggestionSources,
    depth = 0,
  ): Promise<string[]> {
    const ids: string[] = [];
    const sha = sha256Hex(file.bytes);
    const errors: Record<string, string> = {};
    if (sha !== file.sha256) errors.integrity = 'sha256_mismatch';
    const dup = await this.deps.db.importItem.findFirst({
      where: {
        sha256: sha,
        batchId: { not: batchId },
        status: { notIn: ['excluded', 'failed', 'duplicate'] },
      },
      orderBy: { id: 'asc' },
    });
    let status: ItemRow['status'] = 'received';
    let text = '';
    let ocrApplied = false;
    let ocrConfidence: number | null = null;
    const scan = await this.scanner.scan(file.bytes, file.filename);
    const children: { filename: string; mime: string; bytes: Uint8Array; path?: string }[] = [];
    if (!scan.clean) {
      status = 'failed';
      errors.virus = scan.signature;
    } else if (errors.integrity) {
      status = 'failed';
    } else if (dup) {
      status = 'duplicate';
    } else if (file.mime === 'application/zip' && depth < 2) {
      try {
        for (const e of await safeUnzip(file.bytes)) {
          const name = e.path.split('/').pop() ?? e.path;
          children.push({ filename: name, mime: mimeOf(name), bytes: e.bytes, path: e.path });
        }
        status = 'excluded';
        errors.container = 'archive_extracted';
      } catch (err) {
        status = 'failed';
        errors.zip = err instanceof BiovigilError ? err.i18nKey : 'zip_invalid';
      }
    } else if (file.mime === 'message/rfc822' || file.mime === 'application/vnd.ms-outlook') {
      try {
        const mail =
          file.mime === 'message/rfc822'
            ? parseEml(file.bytes)
            : await this.requireMsg().parse(file.bytes);
        text = [`${mail.subject}`, mail.from, mail.date ?? '', mail.text]
          .filter(Boolean)
          .join('\n');
        for (const a of mail.attachments)
          children.push({
            filename: a.filename,
            mime: a.mime === 'application/octet-stream' ? mimeOf(a.filename) : a.mime,
            bytes: a.bytes,
          });
        status = 'needs_review';
      } catch (err) {
        status = 'failed';
        errors.email = err instanceof BiovigilError ? err.i18nKey : 'email_invalid';
      }
    } else {
      const ex = await this.extractor.extract(file.bytes, file.mime, file.filename);
      text = ex.text;
      if (!ex.hasTextLayer && OCR_MIMES.includes(file.mime) && this.deps.ocr) {
        const r = await this.deps.ocr.recognize(file.bytes, file.mime, ['fra', 'eng']);
        text = r.text;
        ocrApplied = true;
        ocrConfidence = r.confidence;
      }
      status = 'needs_review';
    }
    const textFile = text
      ? await this.deps.store.put(ctx, {
          bytes: new Uint8Array(Buffer.from(text, 'utf8')),
          mime: 'text/plain',
          filename: `${file.filename}.txt`,
        })
      : undefined;
    const pii = text ? piiHeuristics(text) : { suspected: false, reasons: [] };
    const suggestions = text ? suggestLinks(text, sources) : [];
    const language = text ? detectLanguage(text) : null;
    const row = await this.tx(ctx, async (tx, tctx) => {
      const item = await tx.importItem.create({
        data: {
          batchId,
          parentItemId,
          originalFilename: file.filename,
          originalPath: file.path ?? null,
          fileId: file.fileId,
          sha256: sha,
          mime: file.mime,
          status,
          textFileId: textFile?.fileId ?? null,
          ocrApplied,
          ocrConfidence,
          detectedLanguage: language,
          piiSuspected: pii.suspected,
          duplicateOfItemId: dup?.id ?? null,
          suggestions: suggestions as unknown as Prisma.InputJsonValue,
          ...(Object.keys(errors).length
            ? { errors: { ...errors, pii: pii.reasons } as Prisma.InputJsonValue }
            : pii.suspected
              ? { errors: { pii: pii.reasons } as Prisma.InputJsonValue }
              : {}),
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'import',
        entity: { module: 'm0', type: IMPORT_ITEM_ENTITY_TYPE, id: item.id as UUID },
        after: {
          batchId,
          sha256: sha,
          status,
          ocrApplied,
          piiSuspected: pii.suspected,
          ...(dup ? { duplicateOfItemId: dup.id } : {}),
        },
      });
      return item;
    });
    ids.push(row.id);
    for (const c of children) {
      const stored = await this.deps.store.put(ctx, {
        bytes: c.bytes,
        mime: c.mime,
        filename: c.filename,
      });
      ids.push(
        ...(await this.ingest(
          ctx,
          batchId,
          {
            fileId: stored.fileId,
            bytes: c.bytes,
            filename: c.filename,
            mime: c.mime,
            sha256: stored.sha256,
            ...(c.path ? { path: c.path } : {}),
          },
          row.id,
          sources,
          depth + 1,
        )),
      );
    }
    return ids;
  }

  private requireMsg(): MsgParser {
    if (!this.deps.msg) throw new BiovigilError('INVALID_STATE', 'errors.import.msg_unsupported');
    return this.deps.msg;
  }

  /**
   * Ajoute des fichiers déjà déposés (`/files`). Le stockage ne conserve aucun nom de fichier
   * (PII possibles) : `filenames` (facultatif) donne le nom d'origine de chaque fichier.
   */
  async addFiles(
    ctx: RequestContext,
    batchId: UUID,
    fileIds: UUID[],
    filenames: Readonly<Record<string, string>> = {},
  ): Promise<{ itemIds: UUID[] }> {
    await this.deps.authz.assert(ctx, 'core.import.run');
    const batch = await this.deps.db.importBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new BiovigilError('NOT_FOUND', 'errors.import.batch_not_found');
    if (!['draft', 'ingesting', 'review'].includes(batch.status)) {
      throw new BiovigilError('INVALID_STATE', 'errors.import.batch_closed');
    }
    await this.deps.db.importBatch.update({
      where: { id: batchId },
      data: { status: 'ingesting' },
    });
    const sources = await this.sources();
    const ids: string[] = [];
    for (const fileId of fileIds) {
      const meta = await this.deps.db.fileObject.findUnique({ where: { id: fileId } });
      if (!meta) throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found');
      const got = await this.deps.store.get(ctx, fileId);
      const bytes = await readAll(got.stream);
      const filename = filenames[fileId]?.trim() || `${fileId}.bin`;
      const mime = got.mime === 'application/octet-stream' ? mimeOf(filename) : got.mime;
      ids.push(
        ...(await this.ingest(
          ctx,
          batchId,
          { fileId, bytes, filename, mime, sha256: got.sha256 },
          null,
          sources,
        )),
      );
    }
    await this.refreshCounts(batchId, 'review');
    return { itemIds: ids as UUID[] };
  }

  private async refreshCounts(
    batchId: string,
    status?: 'review' | 'completed',
    db: Tx | PrismaClient = this.deps.db,
  ) {
    const groups = await db.importItem.groupBy({
      by: ['status'],
      where: { batchId },
      _count: { _all: true },
    });
    const counts = Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
    await db.importBatch.update({
      where: { id: batchId },
      data: { counts, ...(status ? { status } : {}) },
    });
    return counts as Record<string, number>;
  }

  async getBatch(ctx: RequestContext, batchId: UUID) {
    await this.deps.authz.assert(ctx, 'core.import.review');
    const batch = await this.deps.db.importBatch.findUnique({
      where: { id: batchId },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    if (!batch) throw new BiovigilError('NOT_FOUND', 'errors.import.batch_not_found');
    return batch;
  }

  async listBatches(ctx: RequestContext) {
    await this.deps.authz.assert(ctx, 'core.import.review');
    return this.deps.db.importBatch.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  }

  async getItem(ctx: RequestContext, itemId: UUID): Promise<ItemRow> {
    await this.deps.authz.assert(ctx, 'core.import.review');
    const item = await this.deps.db.importItem.findUnique({ where: { id: itemId } });
    if (!item) throw new BiovigilError('NOT_FOUND', 'errors.import.item_not_found');
    return item;
  }

  async confirmItem(
    ctx: RequestContext,
    itemId: UUID,
    raw: ConfirmImportItemInput,
  ): Promise<{ documentId: UUID }> {
    await this.deps.authz.assert(ctx, 'core.import.review');
    const input = confirmImportItemInputSchema.parse(raw);
    const item = await this.getItem(ctx, itemId);
    if (!['needs_review', 'extracted', 'received'].includes(item.status)) {
      throw new BiovigilError('INVALID_STATE', 'errors.import.item_state', { status: item.status });
    }
    // Valeur prudente : PII suspectées → au moins `restricted_pii`.
    if (item.piiSuspected && input.confidentiality !== 'restricted_pii') {
      throw new BiovigilError('VALIDATION', 'errors.import.pii_requires_restricted');
    }
    const doc = await this.deps.repository.create(ctx, {
      type: input.type,
      title: input.title,
      module: 'm0',
      language: input.language,
      classificationCode: input.classificationCode,
      confidentiality: input.confidentiality,
      links: input.links.map((l) => ({ entity: l.entity, ...(l.role ? { role: l.role } : {}) })),
      source: { kind: 'upload', fileId: item.fileId as UUID },
    } as never);
    const text =
      item.textFileId && input.confidentiality !== 'restricted_pii'
        ? Buffer.from(
            await readAll((await this.deps.store.get(ctx, item.textFileId as UUID)).stream),
          ).toString('utf8')
        : '';
    await this.tx(ctx, async (tx, tctx) => {
      await tx.document.update({ where: { id: doc.id }, data: { origin: 'imported' } });
      await tx.importItem.update({
        where: { id: item.id },
        data: {
          status: 'confirmed',
          confirmedDocumentId: doc.id,
          reviewedBy: ctx.actor.id,
          reviewedAt: this.now(),
        },
      });
      // Le texte n'est indexé qu'après confirmation (REQ-M0-060), jamais pour `restricted_pii`.
      if (text) {
        await tx.searchEntry.updateMany({
          where: { sourceModule: 'm0', sourceType: 'document', sourceId: doc.id },
          data: { body: text.slice(0, 200_000) },
        });
      }
      await this.deps.audit.record(tctx, {
        action: 'status_change',
        entity: { module: 'm0', type: IMPORT_ITEM_ENTITY_TYPE, id: item.id as UUID },
        before: { status: item.status },
        after: { status: 'confirmed', documentId: doc.id, originalStatus: input.originalStatus },
      });
      await this.deps.events.publish(tctx, coreImportItemConfirmed, {
        itemId: item.id as UUID,
        documentId: doc.id,
        links: input.links.map((l) => l.entity),
      });
      await this.refreshCounts(item.batchId, undefined, tx);
    });
    return { documentId: doc.id };
  }

  async excludeItem(ctx: RequestContext, itemId: UUID, reason: string): Promise<void> {
    await this.deps.authz.assert(ctx, 'core.import.review');
    if (!reason?.trim()) throw new BiovigilError('REASON_REQUIRED', 'errors.audit.reason_required');
    const item = await this.getItem(ctx, itemId);
    if (item.status === 'confirmed')
      throw new BiovigilError('INVALID_STATE', 'errors.import.item_state');
    await this.tx(ctx, async (tx, tctx) => {
      await tx.importItem.update({
        where: { id: item.id },
        data: {
          status: 'excluded',
          reviewedBy: ctx.actor.id,
          reviewedAt: this.now(),
          errors: { ...((item.errors as object) ?? {}), excludedReason: reason },
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'status_change',
        entity: { module: 'm0', type: IMPORT_ITEM_ENTITY_TYPE, id: item.id as UUID },
        before: { status: item.status },
        after: { status: 'excluded' },
        reason,
      });
      await this.refreshCounts(item.batchId, undefined, tx);
    });
  }

  async closeBatch(
    ctx: RequestContext,
    batchId: UUID,
  ): Promise<{ transferRecordDocumentId: UUID }> {
    await this.deps.authz.assert(ctx, 'core.import.run');
    const batch = await this.getBatch(ctx, batchId);
    if (batch.status === 'completed')
      throw new BiovigilError('INVALID_STATE', 'errors.import.batch_closed');
    const open = batch.items.filter((i) => i.status !== 'confirmed' && i.status !== 'excluded');
    if (open.length > 0) {
      throw new BiovigilError('VALIDATION', 'errors.import.items_pending', { count: open.length });
    }
    const counts: Record<string, number> = {};
    for (const i of batch.items) counts[i.status] = (counts[i.status] ?? 0) + 1;
    const cell = (t: string, header = false) => ({
      type: header ? 'tableHeader' : 'tableCell',
      content: [{ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] }],
    });
    const content = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: `Procès-verbal de transfert ${batch.number}` }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `Source : ${batch.sourceDescription}` }],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `Opérateur : ${batch.startedBy} ; clôture : ${this.now().toISOString()}`,
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `Comptes : ${Object.entries(counts)
                .map(([k, v]) => `${k} ${v}`)
                .join(', ')}`,
            },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                cell('Fichier', true),
                cell('SHA-256', true),
                cell('Statut', true),
                cell('Motif ou document', true),
              ],
            },
            ...batch.items.map((i) => ({
              type: 'tableRow',
              content: [
                cell(i.originalPath ?? i.originalFilename),
                cell(i.sha256),
                cell(i.status),
                cell(
                  i.confirmedDocumentId ??
                    String(
                      (i.errors as { excludedReason?: string; container?: string } | null)
                        ?.excludedReason ??
                        (i.errors as { container?: string } | null)?.container ??
                        '',
                    ),
                ),
              ],
            })),
          ],
        },
      ],
    };
    const node = await this.deps.db.classificationNode.findFirst({
      where: { active: true },
      orderBy: { code: 'asc' },
    });
    const record = await this.deps.repository.create(ctx, {
      type: 'validation_record',
      title: `Procès-verbal de transfert ${batch.number}`,
      module: 'm0',
      language: 'fr',
      classificationCode: node?.code ?? 'CORE-IMPORT',
      source: { kind: 'generated', tiptapJson: content },
      signaturePlanOverride: [
        { order: 1, meaning: 'authored', assigneeUserId: ctx.actor.id },
        { order: 2, meaning: 'reviewed', assigneeRole: 'qa' },
      ],
    } as never);
    await this.tx(ctx, async (tx, tctx) => {
      await tx.importBatch.update({
        where: { id: batchId },
        data: {
          status: 'completed',
          completedAt: this.now(),
          transferRecordDocumentId: record.id,
          counts,
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'status_change',
        entity: { module: 'm0', type: IMPORT_BATCH_ENTITY_TYPE, id: batchId },
        before: { status: batch.status },
        after: { status: 'completed', counts, transferRecordDocumentId: record.id },
      });
      await this.deps.events.publish(tctx, coreImportBatchCompleted, {
        batchId,
        counts: counts as never,
        transferRecordDocumentId: record.id,
      });
    });
    return { transferRecordDocumentId: record.id };
  }
}
