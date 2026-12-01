/**
 * Dépôt PostgreSQL des messages E2B et des accusés (`icsr_e2b_message`, `icsr_e2b_ack`). La base
 * garantit l'unicité des numéros de lot et de message, la signature `submitted` dès
 * `approved_for_submission` et l'absence de suppression physique.
 *
 * @packageDocumentation
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import { m1TxScope } from '../store/prisma-repository.js';
import {
  assertMessageInvariants,
  type AckRecord,
  type IcsrMessageRepository,
  type MessageRecord,
  type RuleResult,
} from './message-store.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

const iso = (d: Date | null | undefined) => (d ? (d.toISOString() as IsoInstant) : undefined);
const isTx = (tx: unknown): tx is Tx =>
  Boolean(tx && typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function');

const include = { caseVersion: { include: { case: true } } } as const;
type Row = Prisma.IcsrE2bMessageGetPayload<{ include: typeof include }>;

/** Dépôt PostgreSQL des messages de M1. */
export class PrismaIcsrMessageRepository implements IcsrMessageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private get r(): Db {
    return m1TxScope.getStore() ?? this.prisma;
  }
  private w(tctx: TxRequestContext): Db {
    return isTx(tctx.tx) ? tctx.tx : (m1TxScope.getStore() ?? this.prisma);
  }

  private of(r: Row): MessageRecord {
    const m: MessageRecord = {
      id: r.id as UUID,
      caseId: r.caseVersion.caseId as UUID,
      caseVersionId: r.caseVersionId as UUID,
      versionNo: r.caseVersion.versionNo,
      destination: r.destination,
      format: r.format,
      profile: r.profile,
      batchNumber: r.batchNumber,
      messageNumber: r.messageNumber,
      safetyReportId: r.caseVersion.case.safetyReportId,
      senderId: r.senderId,
      receiverId: r.receiverId,
      reportKind: r.reportKind,
      ruleResults: (r.ruleResults ?? []) as unknown as RuleResult[],
      status: r.status,
      generatedById: r.generatedById as UUID,
      generatedAt: iso(r.generatedAt) as IsoInstant,
    };
    if (r.partnerId) m.partnerId = r.partnerId as UUID;
    if (r.xmlAttachmentId) m.xmlAttachmentId = r.xmlAttachmentId as UUID;
    if (r.documentVersionId) m.documentVersionId = r.documentVersionId as UUID;
    if (r.xmlSha256) m.xmlSha256 = r.xmlSha256;
    if (r.xsdValid !== null) m.xsdValid = r.xsdValid;
    if (r.submissionSignatureId) m.submissionSignatureId = r.submissionSignatureId as UUID;
    if (r.submissionId) m.submissionId = r.submissionId as UUID;
    if (r.deadlineId) m.deadlineId = r.deadlineId as UUID;
    if (r.sentAt) m.sentAt = iso(r.sentAt) as IsoInstant;
    if (r.supersededById) m.supersededById = r.supersededById as UUID;
    return m;
  }

  private data(rec: MessageRecord) {
    return {
      caseVersionId: rec.caseVersionId,
      destination: rec.destination,
      partnerId: rec.partnerId ?? null,
      format: rec.format,
      profile: rec.profile,
      batchNumber: rec.batchNumber,
      messageNumber: rec.messageNumber,
      senderId: rec.senderId,
      receiverId: rec.receiverId,
      reportKind: rec.reportKind,
      xmlAttachmentId: rec.xmlAttachmentId ?? null,
      documentVersionId: rec.documentVersionId ?? null,
      xmlSha256: rec.xmlSha256 ?? null,
      xsdValid: rec.xsdValid ?? null,
      ruleResults: rec.ruleResults as unknown as Prisma.InputJsonValue,
      status: rec.status,
      submissionSignatureId: rec.submissionSignatureId ?? null,
      submissionId: rec.submissionId ?? null,
      deadlineId: rec.deadlineId ?? null,
      sentAt: rec.sentAt ? new Date(rec.sentAt) : null,
      supersededById: rec.supersededById ?? null,
      generatedById: rec.generatedById,
      generatedAt: new Date(rec.generatedAt),
    };
  }

  async getMessage(id: UUID) {
    const r = await this.r.icsrE2bMessage.findUnique({ where: { id }, include });
    return r ? this.of(r) : undefined;
  }
  async findBySubmission(submissionId: UUID) {
    const r = await this.r.icsrE2bMessage.findFirst({ where: { submissionId }, include });
    return r ? this.of(r) : undefined;
  }
  async listForCase(caseId: UUID) {
    const rows = await this.r.icsrE2bMessage.findMany({
      where: { caseVersion: { caseId } },
      include,
      orderBy: { generatedAt: 'asc' },
    });
    return rows.map((r) => this.of(r));
  }
  async listMessages(filter: { status?: readonly string[]; limit?: number } = {}) {
    const rows = await this.r.icsrE2bMessage.findMany({
      where: filter.status?.length ? { status: { in: filter.status as never } } : {},
      include,
      orderBy: { generatedAt: 'desc' },
      take: filter.limit ?? 200,
    });
    return rows.map((r) => this.of(r));
  }
  async insertMessage(tctx: TxRequestContext, rec: MessageRecord) {
    assertMessageInvariants(rec);
    try {
      await this.w(tctx).icsrE2bMessage.create({ data: { id: rec.id, ...this.data(rec) } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        fail('CONFLICT', 'message_number_taken');
      }
      throw e;
    }
  }
  async updateMessage(tctx: TxRequestContext, rec: MessageRecord) {
    assertMessageInvariants(rec);
    await this.w(tctx).icsrE2bMessage.update({ where: { id: rec.id }, data: this.data(rec) });
  }

  private ackOf(a: Prisma.IcsrE2bAckGetPayload<object>): AckRecord {
    const rec: AckRecord = {
      id: a.id as UUID,
      ackAttachmentId: a.ackAttachmentId as UUID,
      receivedAt: iso(a.receivedAt) as IsoInstant,
      ackBatchRef: a.ackBatchRef,
      batchCode: a.batchCode,
      errors: (a.errors ?? []) as string[],
      reconciled: a.reconciled,
    };
    if (a.messageId) rec.messageId = a.messageId as UUID;
    if (a.ackMessageRef) rec.ackMessageRef = a.ackMessageRef;
    if (a.messageCode) rec.messageCode = a.messageCode;
    if (a.receiverLocalNo) rec.receiverLocalNo = a.receiverLocalNo;
    if (a.hcOfficialReceiptAt) rec.hcOfficialReceiptAt = iso(a.hcOfficialReceiptAt) as IsoInstant;
    return rec;
  }

  async listAcks(messageId: UUID) {
    const rows = await this.r.icsrE2bAck.findMany({
      where: { messageId },
      orderBy: { receivedAt: 'asc' },
    });
    return rows.map((a) => this.ackOf(a));
  }
  async findAckByFile(ackAttachmentId: UUID) {
    const a = await this.r.icsrE2bAck.findUnique({ where: { ackAttachmentId } });
    return a ? this.ackOf(a) : undefined;
  }
  async insertAck(tctx: TxRequestContext, rec: AckRecord) {
    await this.w(tctx).icsrE2bAck.create({
      data: {
        id: rec.id,
        messageId: rec.messageId ?? null,
        ackAttachmentId: rec.ackAttachmentId,
        receivedAt: new Date(rec.receivedAt),
        ackBatchRef: rec.ackBatchRef,
        ackMessageRef: rec.ackMessageRef ?? null,
        batchCode: rec.batchCode,
        messageCode: rec.messageCode ?? null,
        receiverLocalNo: rec.receiverLocalNo ?? null,
        errors: rec.errors,
        reconciled: rec.reconciled,
        hcOfficialReceiptAt: rec.hcOfficialReceiptAt ? new Date(rec.hcOfficialReceiptAt) : null,
      },
    });
  }
}
