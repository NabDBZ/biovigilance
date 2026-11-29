/**
 * Conservation, gels juridiques et destruction contrôlée (lot M0-29 ; REQ-M0-048, REQ-M0-061).
 *
 * - **Admissibilité** ({@link disposalEligibility}) : fin de conservation fixée et échue (jamais
 *   pour une durée indéterminée ou une classe `keep_permanent`), aucun gel juridique, document
 *   actif. Sinon `RETENTION_HOLD` (destruction prématurée impossible).
 * - **Gels** : un gel couvre des documents nommés ou ceux rattachés à une entité ; il bloque toute
 *   destruction jusqu'à sa levée motivée.
 * - **Demande** (`BIO-DSP-AAAA-NNNNNN`) : documents admissibles → `pending_disposal`.
 * - **Approbation par deux signatures** (`approved`, cible `entity_snapshot`
 *   `m0/disposal_request/{id}`) : deux personnes distinctes, autres que le demandeur, dont au moins
 *   une de l'AQ (`qa`) ; `proposed → under_review → approved`.
 * - **Exécution** (signature de l'exécutant sur la même cible) : nouvelle vérification de
 *   l'admissibilité, purge des fichiers (rendus, originaux), effacement du contenu des versions
 *   (exception de la garde d'immuabilité limitée à une demande approuvée, migration M0-29),
 *   **effacement cryptographique** (clé de données de la portée du document), retrait de l'index,
 *   fiche résiduelle (`disposed` : numéro, titre, hachages), certificat de destruction (document
 *   `certificate` soumis à la signature de l'AQ), audit `dispose` et
 *   `core.retention.disposal_executed`.
 *
 * @packageDocumentation
 */
import type {
  m0Api} from '@biovigil/contracts';
import {
  BiovigilError,
  coreDocumentLegalHoldChanged,
  coreRetentionDisposalExecuted,
  type AuditService,
  type AuthzService,
  type EntityRef,
  type EventBus,
  type Page,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { z } from 'zod';
import type { DocumentRepository } from '../repository/repository.js';
import { DOCUMENT_ENTITY_TYPE } from '../repository/entity-types.js';

/** Type d'entité auditée d'une demande de destruction. */
export const DISPOSAL_ENTITY_TYPE = 'disposal_request';
/** Type d'entité auditée d'un gel juridique. */
export const LEGAL_HOLD_ENTITY_TYPE = 'legal_hold';

type DisposalView = z.infer<typeof m0Api.disposalViewSchema>;
type LegalHoldView = z.infer<typeof m0Api.legalHoldViewSchema>;
type Tx = Prisma.TransactionClient;

/** Motif d'inadmissibilité. */
export type IneligibleReason =
  | 'period_not_elapsed'
  | 'indefinite_retention'
  | 'permanent_class'
  | 'legal_hold'
  | 'not_active';

/** Admissibilité à la destruction d'un document. */
export function disposalEligibility(
  doc: { retentionUntil: Date | null; legalHold: boolean; lifecycle: string },
  cls: { endAction: string } | null,
  now: Date,
  allowPending = false,
): { eligible: true } | { eligible: false; reason: IneligibleReason } {
  if (doc.legalHold) return { eligible: false, reason: 'legal_hold' };
  if (doc.lifecycle !== 'active' && !(allowPending && doc.lifecycle === 'pending_disposal')) {
    return { eligible: false, reason: 'not_active' };
  }
  if (cls?.endAction === 'keep_permanent') return { eligible: false, reason: 'permanent_class' };
  if (!doc.retentionUntil) return { eligible: false, reason: 'indefinite_retention' };
  if (doc.retentionUntil.getTime() > now.getTime()) {
    return { eligible: false, reason: 'period_not_elapsed' };
  }
  return { eligible: true };
}

/** Purge physique d'un fichier (stockage objet, fiche résiduelle conservée). */
export interface FilePurger {
  purge(ctx: RequestContext & { tx: TxClient }, fileId: UUID, reason: string): Promise<void>;
}

/** Effacement cryptographique d'une portée (`encryption_keys`). */
export interface KeyShredder {
  destroy(scope: EntityRef, disposalId: UUID, tx: TxClient): Promise<boolean>;
}

/** Dépendances. */
export interface RetentionServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  events: EventBus;
  authz: Pick<AuthzService, 'assert' | 'can'>;
  repository: DocumentRepository;
  files: FilePurger;
  keys: KeyShredder;
  now?: () => Date;
}

function iso(d: Date): string {
  return d.toISOString();
}

function disposalView(r: Prisma.DisposalRequestGetPayload<object>): DisposalView {
  return {
    id: r.id as UUID,
    number: r.number,
    status: r.status,
    documentIds: r.documentIds as UUID[],
    justification: r.justification,
    requestedBy: r.requestedBy as UUID,
    ...(r.executedAt ? { executedAt: iso(r.executedAt) } : {}),
    ...(r.certificateDocumentId ? { certificateDocumentId: r.certificateDocumentId as UUID } : {}),
    createdAt: iso(r.createdAt),
  };
}

function holdView(r: Prisma.LegalHoldGetPayload<object>): LegalHoldView {
  return {
    id: r.id as UUID,
    reason: r.reason,
    scope: r.scope as LegalHoldView['scope'],
    placedBy: r.placedBy as UUID,
    placedAt: iso(r.placedAt),
    ...(r.releasedBy ? { releasedBy: r.releasedBy as UUID } : {}),
    ...(r.releasedAt ? { releasedAt: iso(r.releasedAt) } : {}),
  };
}

/** Service de conservation. */
export class PrismaRetentionService {
  constructor(private readonly deps: RetentionServiceDeps) {}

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

  /** Documents couverts par la portée d'un gel. */
  private async holdDocuments(
    db: Tx | PrismaClient,
    scope: LegalHoldView['scope'],
  ): Promise<string[]> {
    const ids = new Set<string>(scope.documentIds ?? []);
    if (scope.entity) {
      const links = await db.documentLink.findMany({
        where: {
          entityModule: scope.entity.module,
          entityType: scope.entity.type,
          entityId: scope.entity.id,
        },
        select: { documentId: true },
      });
      for (const l of links) ids.add(l.documentId);
    }
    return [...ids];
  }

  // ───────────────────────────── Gels juridiques ─────────────────────────────

  async placeLegalHold(
    ctx: RequestContext,
    input: z.infer<typeof m0Api.legalHoldBodySchema>,
  ): Promise<LegalHoldView> {
    await this.deps.authz.assert(ctx, 'core.legal_hold.manage');
    return this.tx(ctx, async (tx, tctx) => {
      const documentIds = await this.holdDocuments(tx, input.scope);
      const found = await tx.document.findMany({
        where: { id: { in: documentIds } },
        select: { id: true, lifecycle: true },
      });
      if (found.length !== documentIds.length) {
        throw new BiovigilError('NOT_FOUND', 'core.documents.errors.notFound');
      }
      if (found.some((d) => d.lifecycle === 'disposed')) {
        throw new BiovigilError('INVALID_STATE', 'errors.retention.already_disposed');
      }
      const hold = await tx.legalHold.create({
        data: {
          reason: input.reason,
          scope: input.scope as Prisma.InputJsonValue,
          placedBy: ctx.actor.id,
        },
      });
      await tx.document.updateMany({
        where: { id: { in: documentIds } },
        data: { legalHold: true },
      });
      await this.deps.audit.record(tctx, {
        action: 'legal_hold',
        entity: { module: 'm0', type: LEGAL_HOLD_ENTITY_TYPE, id: hold.id as UUID },
        after: { placed: true, documents: documentIds.length },
        reason: input.reason,
      });
      for (const id of documentIds) {
        await this.deps.audit.record(tctx, {
          action: 'legal_hold',
          entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: id as UUID },
          before: { legalHold: false },
          after: { legalHold: true },
          reason: input.reason,
          metadata: { holdId: hold.id },
        });
      }
      await this.deps.events.publish(tctx, coreDocumentLegalHoldChanged, {
        holdId: hold.id as UUID,
        documentIds: documentIds as UUID[],
        placed: true,
      });
      return holdView(hold);
    });
  }

  async releaseLegalHold(ctx: RequestContext, id: UUID, reason: string): Promise<LegalHoldView> {
    await this.deps.authz.assert(ctx, 'core.legal_hold.manage');
    if (!reason?.trim()) throw new BiovigilError('REASON_REQUIRED', 'errors.audit.reason_required');
    return this.tx(ctx, async (tx, tctx) => {
      const hold = await tx.legalHold.findUnique({ where: { id } });
      if (!hold) throw new BiovigilError('NOT_FOUND', 'errors.retention.hold_not_found');
      if (hold.releasedAt)
        throw new BiovigilError('INVALID_STATE', 'errors.retention.hold_released');
      const released = await tx.legalHold.update({
        where: { id },
        data: { releasedAt: this.now(), releasedBy: ctx.actor.id },
      });
      const documentIds = await this.holdDocuments(tx, hold.scope as LegalHoldView['scope']);
      // Un document reste gelé tant qu'un autre gel actif le couvre.
      const active = await tx.legalHold.findMany({ where: { releasedAt: null } });
      const stillHeld = new Set<string>();
      for (const h of active) {
        for (const d of await this.holdDocuments(tx, h.scope as LegalHoldView['scope']))
          stillHeld.add(d);
      }
      const freed = documentIds.filter((d) => !stillHeld.has(d));
      await tx.document.updateMany({ where: { id: { in: freed } }, data: { legalHold: false } });
      await this.deps.audit.record(tctx, {
        action: 'legal_hold',
        entity: { module: 'm0', type: LEGAL_HOLD_ENTITY_TYPE, id },
        before: { placed: true },
        after: { placed: false, documentsFreed: freed.length },
        reason,
      });
      await this.deps.events.publish(tctx, coreDocumentLegalHoldChanged, {
        holdId: id,
        documentIds: documentIds as UUID[],
        placed: false,
      });
      return holdView(released);
    });
  }

  async listLegalHolds(ctx: RequestContext): Promise<LegalHoldView[]> {
    await this.deps.authz.assert(ctx, 'core.legal_hold.manage');
    const rows = await this.deps.db.legalHold.findMany({
      orderBy: { placedAt: 'desc' },
      take: 200,
    });
    return rows.map(holdView);
  }

  // ───────────────────────────── Destruction ─────────────────────────────

  /** Documents admissibles à la destruction (échéance passée, sans gel). */
  async eligibleDocuments(ctx: RequestContext, limit = 200) {
    await this.deps.authz.assert(ctx, 'core.disposal.request');
    const rows = await this.deps.db.document.findMany({
      where: { lifecycle: 'active', legalHold: false, retentionUntil: { lte: this.now() } },
      orderBy: { retentionUntil: 'asc' },
      take: limit,
      select: {
        id: true,
        number: true,
        title: true,
        retentionUntil: true,
        retentionClassCode: true,
      },
    });
    const classes = await this.deps.db.retentionClass.findMany();
    const permanent = new Set(
      classes.filter((c) => c.endAction === 'keep_permanent').map((c) => c.code),
    );
    return rows
      .filter((r) => !permanent.has(r.retentionClassCode))
      .map((r) => ({
        id: r.id as UUID,
        number: r.number,
        title: r.title,
        retentionClass: r.retentionClassCode,
        retentionUntil: r.retentionUntil ? iso(r.retentionUntil) : null,
      }));
  }

  async listDisposals(
    ctx: RequestContext,
    page: { cursor?: string; limit?: number } = {},
  ): Promise<Page<DisposalView>> {
    await this.deps.authz.assert(ctx, 'core.disposal.request');
    const limit = Math.min(page.limit ?? 50, 200);
    const rows = await this.deps.db.disposalRequest.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
    return {
      items: rows.slice(0, limit).map(disposalView),
      ...(rows.length > limit ? { nextCursor: rows[limit - 1]?.id as string } : {}),
    };
  }

  private async assertEligible(
    db: Tx | PrismaClient,
    documentIds: string[],
    allowPending: boolean,
  ) {
    const docs = await db.document.findMany({ where: { id: { in: documentIds } } });
    if (docs.length !== new Set(documentIds).size) {
      throw new BiovigilError('NOT_FOUND', 'core.documents.errors.notFound');
    }
    const classes = new Map(
      (
        await db.retentionClass.findMany({
          where: { code: { in: docs.map((d) => d.retentionClassCode) } },
        })
      ).map((c) => [c.code, c]),
    );
    const now = this.now();
    for (const d of docs) {
      const e = disposalEligibility(
        d,
        classes.get(d.retentionClassCode) ?? null,
        now,
        allowPending,
      );
      if (!e.eligible) {
        throw new BiovigilError('RETENTION_HOLD', `errors.retention.${e.reason}`, {
          documentId: d.id,
          number: d.number,
          ...(d.retentionUntil ? { retentionUntil: iso(d.retentionUntil) } : {}),
        });
      }
    }
    return docs;
  }

  async requestDisposal(
    ctx: RequestContext,
    input: z.infer<typeof m0Api.disposalBodySchema>,
  ): Promise<DisposalView> {
    await this.deps.authz.assert(ctx, 'core.disposal.request');
    const documentIds = [...new Set(input.documentIds)];
    return this.tx(ctx, async (tx, tctx) => {
      await this.assertEligible(tx, documentIds, false);
      const [num] = await tx.$queryRaw<{ n: string }[]>`SELECT biovigil_number('DSP') AS n`;
      const row = await tx.disposalRequest.create({
        data: {
          number: num?.n as string,
          documentIds,
          justification: input.justification,
          requestedBy: ctx.actor.id,
        },
      });
      await tx.document.updateMany({
        where: { id: { in: documentIds } },
        data: { lifecycle: 'pending_disposal' },
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: DISPOSAL_ENTITY_TYPE, id: row.id as UUID },
        after: { number: row.number, documents: documentIds.length, status: row.status },
        reason: input.justification,
      });
      for (const id of documentIds) {
        await this.deps.audit.record(tctx, {
          action: 'status_change',
          entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: id as UUID },
          before: { lifecycle: 'active' },
          after: { lifecycle: 'pending_disposal' },
          reason: input.justification,
          metadata: { disposalId: row.id },
        });
      }
      return disposalView(row);
    });
  }

  /** Signatures valides apposées sur la demande (cible `entity_snapshot`). */
  async signaturesOf(db: Tx | PrismaClient, disposalId: string) {
    const snaps = await db.signedSnapshot.findMany({
      where: { entityModule: 'm0', entityType: DISPOSAL_ENTITY_TYPE, entityId: disposalId },
      select: { id: true },
    });
    if (snaps.length === 0) return [];
    return db.signature.findMany({
      where: { snapshotId: { in: snaps.map((s) => s.id) }, invalidatedAt: null },
      orderBy: { signedAt: 'asc' },
    });
  }

  private async requireSignature(
    db: Tx | PrismaClient,
    ctx: RequestContext,
    disposalId: string,
    signatureId: string,
    meanings: string[],
  ) {
    const sigs = await this.signaturesOf(db, disposalId);
    const sig = sigs.find((s) => s.id === signatureId);
    if (!sig || !meanings.includes(sig.meaning)) {
      throw new BiovigilError('VALIDATION', 'errors.retention.signature_invalid');
    }
    if (sig.signerUserId !== ctx.actor.id) {
      throw new BiovigilError('FORBIDDEN', 'core.documents.errors.signerMismatch');
    }
    return { sig, sigs };
  }

  private async isQa(db: Tx | PrismaClient, userId: string): Promise<boolean> {
    const now = this.now();
    const n = await db.userRoleAssignment.count({
      where: {
        userId,
        roleCode: 'qa',
        revokedAt: null,
        approvedBy: { not: null },
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gte: now } }],
      },
    });
    return n > 0;
  }

  async approveDisposal(ctx: RequestContext, id: UUID, signatureId: UUID): Promise<DisposalView> {
    await this.deps.authz.assert(ctx, 'core.disposal.approve');
    return this.tx(ctx, async (tx, tctx) => {
      const row = await tx.disposalRequest.findUnique({ where: { id } });
      if (!row) throw new BiovigilError('NOT_FOUND', 'errors.retention.disposal_not_found');
      if (row.status !== 'proposed' && row.status !== 'under_review') {
        throw new BiovigilError('INVALID_STATE', 'errors.retention.disposal_state', {
          status: row.status,
        });
      }
      if (row.requestedBy === ctx.actor.id) {
        throw new BiovigilError('FORBIDDEN', 'errors.sod.requester_cannot_approve');
      }
      await this.requireSignature(tx, ctx, id, signatureId, ['approved']);
      // Approbations déjà enregistrées par ce service (audit `sign` avec `signatureId`).
      const previous = await tx.auditEvent.findMany({
        where: { module: 'm0', entityType: DISPOSAL_ENTITY_TYPE, entityId: id, action: 'sign' },
        select: { actorId: true, metadata: true },
      });
      const recorded = previous
        .filter(
          (e) => typeof (e.metadata as { approvalOf?: unknown } | null)?.approvalOf === 'string',
        )
        .map((e) => e.actorId);
      if (recorded.includes(ctx.actor.id)) {
        throw new BiovigilError('CONFLICT', 'errors.retention.already_approved');
      }
      const approvers = [...new Set([...recorded, ctx.actor.id])];
      let qa = false;
      for (const a of approvers) if (await this.isQa(tx, a)) qa = true;
      const status = approvers.length >= 2 && qa ? 'approved' : 'under_review';
      const updated = await tx.disposalRequest.update({ where: { id }, data: { status } });
      await this.deps.audit.record(tctx, {
        action: 'sign',
        entity: { module: 'm0', type: DISPOSAL_ENTITY_TYPE, id },
        before: { status: row.status },
        after: { status, approvals: approvers.length },
        metadata: { signatureId, approvalOf: id },
      });
      return disposalView(updated);
    });
  }

  async executeDisposal(ctx: RequestContext, id: UUID, signatureId: UUID): Promise<DisposalView> {
    await this.deps.authz.assert(ctx, 'core.disposal.approve');
    const row = await this.deps.db.disposalRequest.findUnique({ where: { id } });
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.retention.disposal_not_found');
    if (row.status !== 'approved') {
      throw new BiovigilError('INVALID_STATE', 'errors.retention.disposal_state', {
        status: row.status,
      });
    }
    await this.requireSignature(this.deps.db, ctx, id, signatureId, ['approved', 'witnessed']);
    const docs = await this.assertEligible(this.deps.db, row.documentIds, true);
    const reason = `Destruction ${row.number}`;
    const residual: { number: string; title: string; hashes: string[] }[] = [];
    const updated = await this.tx(ctx, async (tx, tctx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('biovigil.disposal_request_id', $1, true)`, id);
      for (const d of docs) {
        const versions = await tx.documentVersion.findMany({
          where: { documentId: d.id },
          include: { renditions: true },
        });
        const fileIds = new Set<string>();
        for (const v of versions) {
          for (const r of v.renditions) fileIds.add(r.fileId);
          if (v.sourceFileId) fileIds.add(v.sourceFileId);
        }
        for (const fileId of fileIds) {
          const f = await tx.fileObject.findUnique({
            where: { id: fileId },
            select: { purgedAt: true },
          });
          if (f && !f.purgedAt) await this.deps.files.purge(tctx, fileId as UUID, reason);
        }
        await tx.documentVersion.updateMany({
          where: { documentId: d.id },
          data: {
            contentRef: Prisma.DbNull,
            frozenContent: Prisma.DbNull,
            mergeSnapshot: Prisma.DbNull,
            yjsState: null,
          },
        });
        await this.deps.keys.destroy(
          { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: d.id as UUID },
          id,
          tctx.tx,
        );
        await tx.document.update({ where: { id: d.id }, data: { lifecycle: 'disposed' } });
        await tx.searchEntry.updateMany({
          where: { sourceModule: 'm0', sourceType: DOCUMENT_ENTITY_TYPE, sourceId: d.id },
          data: { deletedAt: this.now(), body: '' },
        });
        residual.push({
          number: d.number,
          title: d.title,
          hashes: versions.map((v) => v.hashSha256).filter((h): h is string => Boolean(h)),
        });
        await this.deps.audit.record(tctx, {
          action: 'dispose',
          entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: d.id as UUID },
          before: { lifecycle: d.lifecycle },
          after: { lifecycle: 'disposed', filesPurged: fileIds.size },
          reason,
          metadata: { disposalId: id, signatureId },
        });
      }
      return tx.disposalRequest.update({
        where: { id },
        data: { status: 'executed', executedAt: this.now() },
      });
    });
    // Certificat de destruction : document `certificate` (fiche résiduelle lisible), soumis
    // ensuite au circuit de signature de l'AQ.
    const first = docs[0];
    const node = first
      ? await this.deps.db.classificationNode.findUnique({
          where: { id: first.classificationNodeId },
        })
      : null;
    const lines = residual.map((r) => `${r.number} — ${r.title} — ${r.hashes.join(', ') || '—'}`);
    const cert = await this.deps.repository.create(ctx, {
      type: 'certificate',
      title: `Certificat de destruction ${row.number}`,
      module: 'm0',
      language: 'fr',
      classificationCode: node?.code ?? 'CORE-RETENTION',
      source: {
        kind: 'generated',
        tiptapJson: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 1 },
              content: [{ type: 'text', text: `Certificat de destruction ${row.number}` }],
            },
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: `Exécutée le ${iso(updated.executedAt ?? this.now())} ; justification : ${row.justification}`,
                },
              ],
            },
            ...lines.map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })),
          ],
        },
      },
    } as never);
    const final = await this.tx(ctx, async (tx, tctx) => {
      const out = await tx.disposalRequest.update({
        where: { id },
        data: { certificateDocumentId: cert.id },
      });
      await this.deps.audit.record(tctx, {
        action: 'dispose',
        entity: { module: 'm0', type: DISPOSAL_ENTITY_TYPE, id },
        before: { status: 'approved' },
        after: { status: 'executed', documents: docs.length, certificateDocumentId: cert.id },
        reason,
        metadata: { signatureId },
      });
      await this.deps.events.publish(tctx, coreRetentionDisposalExecuted, {
        disposalId: id,
        documentIds: docs.map((d) => d.id as UUID),
        certificateDocumentId: cert.id as UUID,
      });
      return out;
    });
    return disposalView(final);
  }
}
