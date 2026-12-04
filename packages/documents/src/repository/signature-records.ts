/**
 * Enregistrements `Signature` d'une version (M0 §5.2, contrat `esign`) vus par le dépôt
 * documentaire : lecture (`listForTarget`) et invalidation avant l'état `signed`
 * (`invalidateForVersion`).
 *
 * Le service de signature réel (M0-25, `packages/esign`) implémente `EsignService` ; le dépôt ne
 * dépend que de ce sous-ensemble ({@link SignatureRecords}). {@link PrismaSignatureRecords} lit
 * et invalide directement la table `signatures` (ajout seulement : seule l'invalidation est
 * permise par le déclencheur, et seulement avant `signed`) en attendant M0-25.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  coreSignatureInvalidated,
  type AuditService,
  type EsignService,
  type EventBus,
  type RequestContext,
  type SignatureView,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';

/** Sous-ensemble d'`EsignService` utilisé par le dépôt et le cycle de vie. */
export type SignatureRecords = Pick<EsignService, 'listForTarget' | 'invalidateForVersion'>;

type SignatureRow = Prisma.SignatureGetPayload<object>;

/** Vue contractuelle d'une ligne `signatures`. */
export function signatureView(row: SignatureRow): SignatureView {
  return {
    id: row.id as UUID,
    signerUserId: row.signerUserId as UUID,
    signerPrintedName: row.signerPrintedName,
    ...(row.signerTitle ? { signerTitle: row.signerTitle } : {}),
    meaning: row.meaning,
    statement: { fr: row.meaningStatementFr, en: row.meaningStatementEn },
    signedAt: row.signedAt.toISOString(),
    signedHash: row.signedHash,
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.reason && row.reasonRecordOnly ? { reasonRecordOnly: true } : {}),
    ...(row.invalidatedAt ? { invalidatedAt: row.invalidatedAt.toISOString() } : {}),
  };
}

/** Motif court publié dans `core.signature.invalidated` (le texte complet reste dans l'audit). */
function shortReason(reason: string): string {
  return reason.length > 200 ? `${reason.slice(0, 197)}...` : reason;
}

/** Lecture et invalidation des signatures sur la table `signatures`. */
export class PrismaSignatureRecords implements SignatureRecords {
  constructor(
    private readonly deps: {
      prisma: PrismaClient;
      audit: AuditService;
      events: EventBus;
      now?: () => Date;
    },
  ) {}

  async listForTarget(target: {
    documentVersionId?: UUID;
    snapshotId?: UUID;
  }): Promise<SignatureView[]> {
    if (!target.documentVersionId && !target.snapshotId) return [];
    const rows = await this.deps.prisma.signature.findMany({
      where: target.documentVersionId
        ? { documentVersionId: target.documentVersionId }
        : { snapshotId: target.snapshotId ?? null },
      orderBy: [{ signedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(signatureView);
  }

  async invalidateForVersion(
    ctx: RequestContext & { tx: TxClient },
    documentVersionId: UUID,
    reason: string,
  ): Promise<number> {
    const tx = ctx.tx as unknown as Prisma.TransactionClient;
    const rows = await tx.signature.findMany({
      where: { documentVersionId, invalidatedAt: null },
      select: { id: true },
    });
    if (rows.length === 0) return 0;
    const at = (this.deps.now ?? (() => new Date()))();
    for (const r of rows) {
      await tx.signature.update({
        where: { id: r.id },
        data: { invalidatedAt: at, invalidationReason: reason },
      });
      await this.deps.audit.record(ctx, {
        action: 'signature_invalidated',
        entity: { module: 'm0', type: 'signature', id: r.id as UUID },
        before: { invalidatedAt: null },
        after: { invalidatedAt: at.toISOString() },
        reason,
        metadata: { documentVersionId },
      });
    }
    await this.deps.events.publish(ctx, coreSignatureInvalidated, {
      documentVersionId,
      count: rows.length,
      reason: shortReason(reason),
    });
    return rows.length;
  }
}
