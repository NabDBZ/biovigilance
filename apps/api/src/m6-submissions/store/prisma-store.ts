/**
 * Dépôt PostgreSQL de M6 (tables `m6_*`, migration `m6_01_init`) et de la table commune
 * `submissions` (propriété fonctionnelle M6). Les écritures passent par la transaction
 * `ctx.tx` (client Prisma transactionnel) ; les contraintes (idempotence, une transmission en
 * vol par dossier, paquet signé immuable, aucune suppression) sont garanties par la base et
 * traduites en erreurs typées de M6.
 *
 * @packageDocumentation
 */
import type {
  EntityRef,
  ModuleCode,
  SubmissionAuthority,
  SubmissionChannel,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import type {
  M6ContactRole,
  M6DossierIdRequestStatus,
  M6OutageSource,
  M6ReconciliationAnomalyCode,
  M6RulesetCode,
  M6AckMatchMethod,
  M6E2bAckCode,
  M6EnrollmentKind,
  M6Environment,
  M6TransmissionStatus,
} from '@biovigil/contracts/m6';
import { Prisma, type PrismaClient, type M6Channel } from '@prisma/client';
import { m6Fail } from '../common/platform.js';
import type {
  AcknowledgementRow,
  CertificateRow,
  ChannelConfigRow,
  CompanyProfileRow,
  ContactRow,
  DossierIdRequestRow,
  OutageRow,
  RepVersionRow,
  ReconciliationRow,
  ValidationFindingRow,
  ValidationRunRow,
  DeliveryProofRow,
  DossierRow,
  EnrollmentRow,
  PackageFileRow,
  PackageRow,
  SubmissionRequestRow,
  SubmissionRow,
  TransmissionRow,
} from './model.js';
import type { M6Store } from './store.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

/** Projection `SubmissionChannel` (API) → `M6Channel` (base). */
export function toDbChannel(channel: SubmissionChannel): M6Channel {
  return channel.toLowerCase() as M6Channel;
}

const API_CHANNELS: Record<M6Channel, SubmissionChannel> = {
  cesg_as2: 'CESG_AS2',
  cesg_usp: 'CESG_USP',
  cesg_api: 'CESG_API',
  cvp_as2: 'CVP_AS2',
  email: 'email',
  portal: 'portal',
  fax: 'fax',
  mail: 'mail',
  physical_media: 'physical_media',
};

/** Projection `M6Channel` (base) → `SubmissionChannel` (API). */
export function fromDbChannel(channel: M6Channel): SubmissionChannel {
  return API_CHANNELS[channel];
}

const toDate = (d: string | undefined) => (d ? new Date(`${d}T00:00:00Z`) : null);
const fromDate = (d: Date): string => d.toISOString().slice(0, 10);

function pgMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Traduit une violation de contrainte M6 en erreur typée. */
function translate(e: unknown, context: Record<string, string> = {}): never {
  const msg = pgMessage(e);
  if (msg.includes('M6_PACKAGE_LOCKED')) m6Fail('PACKAGE_LOCKED', context);
  if (msg.includes('m6_transmission_one_in_flight_per_dossier')) {
    m6Fail('DOSSIER_TRANSMISSION_IN_FLIGHT', context);
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    const target = JSON.stringify(e.meta?.target ?? '');
    if (target.includes('dossier_code')) m6Fail('DOSSIER_CODE_TAKEN', context);
    // Index partiel « une transmission en vol par dossier » (cible : `dossier_id` ou son nom).
    if (target.includes('dossier_id') || target.includes('one_in_flight')) {
      m6Fail('DOSSIER_TRANSMISSION_IN_FLIGHT', context);
    }
    if (target.includes('fingerprint')) m6Fail('CERTIFICATE_DUPLICATE', context);
    m6Fail('IDEMPOTENCY_CONFLICT', context);
  }
  throw e;
}

/** Dépôt PostgreSQL de M6. */
export class PrismaM6Store implements M6Store {
  constructor(private readonly db: PrismaClient) {}

  private tx(tctx: TxRequestContext): Tx {
    return tctx.tx as unknown as Tx;
  }

  private async guarded<T>(fn: () => Promise<T>, context?: Record<string, string>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      return translate(e, context);
    }
  }

  // ───────────── Submission (table commune) ─────────────

  private submission(r: Prisma.SubmissionGetPayload<object>): SubmissionRow {
    const ref = r.sourceRef as unknown;
    return {
      id: r.id as UUID,
      authority: r.authority as SubmissionAuthority,
      channel: r.channel as SubmissionChannel,
      payloadDocumentVersionIds: r.payloadDocumentVersionIds as UUID[],
      ...(r.dossierId ? { dossierId: r.dossierId } : {}),
      ...(r.sequence ? { sequence: r.sequence } : {}),
      status: r.status,
      sourceModule: r.sourceModule as ModuleCode,
      sourceRef: typeof ref === 'string' ? ref : JSON.stringify(ref),
      ...(r.deadlineId ? { deadlineId: r.deadlineId as UUID } : {}),
      ...(r.sentAt ? { sentAt: r.sentAt } : {}),
      ...(r.ackReceivedAt ? { ackReceivedAt: r.ackReceivedAt } : {}),
      ...(r.hcOfficialReceiptAt ? { hcOfficialReceiptAt: r.hcOfficialReceiptAt } : {}),
      ...(r.deemedReceiptDate ? { deemedReceiptDate: fromDate(r.deemedReceiptDate) } : {}),
      createdAt: r.createdAt,
    };
  }

  private submissionData(row: SubmissionRow) {
    return {
      authority: row.authority,
      channel: row.channel,
      payloadDocumentVersionIds: row.payloadDocumentVersionIds,
      dossierId: row.dossierId ?? null,
      sequence: row.sequence ?? null,
      status: row.status,
      sourceModule: row.sourceModule,
      // `source_ref` est un JSONB : M6 y range la référence technique (chaîne).
      sourceRef: row.sourceRef,
      deadlineId: row.deadlineId ?? null,
      sentAt: row.sentAt ?? null,
      ackReceivedAt: row.ackReceivedAt ?? null,
      hcOfficialReceiptAt: row.hcOfficialReceiptAt ?? null,
      deemedReceiptDate: toDate(row.deemedReceiptDate),
    };
  }

  async getSubmission(id: UUID, db: Db = this.db) {
    const r = await db.submission.findUnique({ where: { id } });
    return r ? this.submission(r) : undefined;
  }
  async insertSubmission(tctx: TxRequestContext, row: SubmissionRow) {
    await this.tx(tctx).submission.create({
      data: { id: row.id, createdAt: row.createdAt, ...this.submissionData(row) },
    });
  }
  async updateSubmission(tctx: TxRequestContext, row: SubmissionRow) {
    await this.tx(tctx).submission.update({
      where: { id: row.id },
      data: this.submissionData(row),
    });
  }

  // ───────────── Demandes ─────────────

  private request(r: Prisma.M6SubmissionRequestGetPayload<object>): SubmissionRequestRow {
    return {
      id: r.id as UUID,
      submissionId: r.submissionId as UUID,
      sourceModule: r.sourceModule as ModuleCode,
      sourceRef: r.sourceRef,
      requestSha256: r.requestSha256,
      ...(r.sourceEntity ? { sourceEntity: r.sourceEntity as unknown as EntityRef } : {}),
      ...(r.icsrMessageId ? { icsrMessageId: r.icsrMessageId as UUID } : {}),
      ...(r.submittedSignatureId ? { submittedSignatureId: r.submittedSignatureId as UUID } : {}),
      deliveryMode: r.deliveryMode,
      requestedById: r.requestedById as UUID,
      createdAt: r.createdAt,
    };
  }
  async findRequest(sourceModule: ModuleCode, sourceRef: string) {
    const r = await this.db.m6SubmissionRequest.findUnique({
      where: { sourceModule_sourceRef: { sourceModule, sourceRef } },
    });
    return r ? this.request(r) : undefined;
  }
  async getRequestForSubmission(submissionId: UUID) {
    const r = await this.db.m6SubmissionRequest.findUnique({ where: { submissionId } });
    return r ? this.request(r) : undefined;
  }
  async insertRequest(tctx: TxRequestContext, row: SubmissionRequestRow) {
    await this.guarded(() =>
      this.tx(tctx).m6SubmissionRequest.create({
        data: {
          id: row.id,
          submissionId: row.submissionId,
          sourceModule: row.sourceModule,
          sourceRef: row.sourceRef,
          requestSha256: row.requestSha256,
          sourceEntity: (row.sourceEntity as unknown as Prisma.InputJsonValue) ?? Prisma.DbNull,
          icsrMessageId: row.icsrMessageId ?? null,
          submittedSignatureId: row.submittedSignatureId ?? null,
          deliveryMode: row.deliveryMode,
          requestedById: row.requestedById,
          createdAt: row.createdAt,
        },
      }),
    );
  }

  // ───────────── Dossiers ─────────────

  async getDossier(id: UUID) {
    const r = await this.db.m6Dossier.findUnique({ where: { id } });
    if (!r) return undefined;
    return {
      id: r.id as UUID,
      dossierCode: r.dossierCode,
      format: r.format,
      kind: r.kind,
      ...(r.productId ? { productId: r.productId as UUID } : {}),
      ...(r.lastSequence !== null ? { lastSequence: r.lastSequence } : {}),
      ...(r.nextSequence !== null ? { nextSequence: r.nextSequence } : {}),
      ...(r.convertedFromId ? { convertedFromId: r.convertedFromId as UUID } : {}),
      status: r.status as DossierRow['status'],
      createdAt: r.createdAt,
    } satisfies DossierRow;
  }
  async insertDossier(tctx: TxRequestContext, row: DossierRow) {
    await this.guarded(() =>
      this.tx(tctx).m6Dossier.create({
        data: {
          id: row.id,
          dossierCode: row.dossierCode,
          format: row.format,
          kind: row.kind,
          productId: row.productId ?? null,
          lastSequence: row.lastSequence ?? null,
          nextSequence: row.nextSequence ?? null,
          convertedFromId: row.convertedFromId ?? null,
          status: row.status,
          createdAt: row.createdAt,
        },
      }),
    );
  }

  // ───────────── Paquets ─────────────

  private pkg(r: Prisma.M6SubmissionPackageGetPayload<object>): PackageRow {
    return {
      id: r.id as UUID,
      submissionId: r.submissionId as UUID,
      packageVersion: r.packageVersion,
      ...(r.dossierId ? { dossierId: r.dossierId as UUID } : {}),
      ...(r.format ? { format: r.format } : {}),
      ...(r.sequence ? { sequence: r.sequence } : {}),
      ...(r.topLevelFolder ? { topLevelFolder: r.topLevelFolder } : {}),
      ...(r.regulatoryActivityType ? { regulatoryActivityType: r.regulatoryActivityType } : {}),
      ...(r.transactionDescription ? { transactionDescription: r.transactionDescription } : {}),
      ...(r.repRtFileRef ? { repRtFileRef: r.repRtFileRef } : {}),
      ...(r.repPiFileRef ? { repPiFileRef: r.repPiFileRef } : {}),
      ...(r.repTemplateVersion ? { repTemplateVersion: r.repTemplateVersion } : {}),
      ...(r.zipRef ? { zipRef: r.zipRef } : {}),
      ...(r.tarGzRef ? { tarGzRef: r.tarGzRef } : {}),
      ...(r.archiveSha256 ? { archiveSha256: r.archiveSha256 } : {}),
      ...(r.manifestSha256 ? { manifestSha256: r.manifestSha256 } : {}),
      totalBytes: Number(r.totalBytes),
      fileCount: r.fileCount,
      status: r.status,
      ...(r.manifestDocumentVersionId
        ? { manifestDocumentVersionId: r.manifestDocumentVersionId as UUID }
        : {}),
      ...(r.signatureId ? { signatureId: r.signatureId as UUID } : {}),
      ...(r.lockedAt ? { lockedAt: r.lockedAt } : {}),
      createdById: r.createdById as UUID,
      createdAt: r.createdAt,
    };
  }
  private pkgData(row: PackageRow) {
    return {
      submissionId: row.submissionId,
      packageVersion: row.packageVersion,
      dossierId: row.dossierId ?? null,
      format: row.format ?? null,
      sequence: row.sequence ?? null,
      topLevelFolder: row.topLevelFolder ?? null,
      regulatoryActivityType: row.regulatoryActivityType ?? null,
      transactionDescription: row.transactionDescription ?? null,
      repRtFileRef: row.repRtFileRef ?? null,
      repPiFileRef: row.repPiFileRef ?? null,
      repTemplateVersion: row.repTemplateVersion ?? null,
      zipRef: row.zipRef ?? null,
      tarGzRef: row.tarGzRef ?? null,
      archiveSha256: row.archiveSha256 ?? null,
      manifestSha256: row.manifestSha256 ?? null,
      totalBytes: BigInt(row.totalBytes),
      fileCount: row.fileCount,
      status: row.status,
      manifestDocumentVersionId: row.manifestDocumentVersionId ?? null,
      signatureId: row.signatureId ?? null,
      lockedAt: row.lockedAt ?? null,
      createdById: row.createdById,
    };
  }
  async getPackage(id: UUID) {
    const r = await this.db.m6SubmissionPackage.findUnique({ where: { id } });
    return r ? this.pkg(r) : undefined;
  }
  async listPackages(submissionId: UUID) {
    const rows = await this.db.m6SubmissionPackage.findMany({
      where: { submissionId },
      orderBy: { packageVersion: 'asc' },
    });
    return rows.map((r) => this.pkg(r));
  }
  async insertPackage(tctx: TxRequestContext, row: PackageRow) {
    await this.guarded(() =>
      this.tx(tctx).m6SubmissionPackage.create({
        data: { id: row.id, createdAt: row.createdAt, ...this.pkgData(row) },
      }),
    );
  }
  async updatePackage(tctx: TxRequestContext, row: PackageRow) {
    await this.guarded(
      () =>
        this.tx(tctx).m6SubmissionPackage.update({
          where: { id: row.id },
          data: this.pkgData(row),
        }),
      { packageId: row.id },
    );
  }
  async listPackageFiles(packageId: UUID) {
    const rows = await this.db.m6PackageFile.findMany({
      where: { packageId },
      orderBy: { relativePath: 'asc' },
    });
    return rows.map(
      (r): PackageFileRow => ({
        id: r.id as UUID,
        packageId: r.packageId as UUID,
        relativePath: r.relativePath,
        fileName: r.fileName,
        bytes: Number(r.bytes),
        sha256: r.sha256,
        md5: r.md5,
        mime: r.mime,
        ...(r.fileRef ? { fileRef: r.fileRef } : {}),
        ...(r.sourceDocumentVersionId
          ? { sourceDocumentVersionId: r.sourceDocumentVersionId as UUID }
          : {}),
        ...(r.pdfVersion ? { pdfVersion: r.pdfVersion } : {}),
        ...(r.pageCount !== null ? { pageCount: r.pageCount } : {}),
        ...(r.hasBookmarks !== null ? { hasBookmarks: r.hasBookmarks } : {}),
        ...(r.isSearchable !== null ? { isSearchable: r.isSearchable } : {}),
      }),
    );
  }
  async insertPackageFiles(tctx: TxRequestContext, rows: PackageFileRow[]) {
    await this.guarded(() =>
      this.tx(tctx).m6PackageFile.createMany({
        data: rows.map((r) => ({
          id: r.id,
          packageId: r.packageId,
          relativePath: r.relativePath,
          fileName: r.fileName,
          bytes: BigInt(r.bytes),
          sha256: r.sha256,
          md5: r.md5,
          mime: r.mime,
          fileRef: r.fileRef ?? null,
          sourceDocumentVersionId: r.sourceDocumentVersionId ?? null,
          pdfVersion: r.pdfVersion ?? null,
          pageCount: r.pageCount ?? null,
          hasBookmarks: r.hasBookmarks ?? null,
          isSearchable: r.isSearchable ?? null,
        })),
      }),
    );
  }

  // ───────────── Transmissions ─────────────

  private transmission(r: Prisma.M6TransmissionGetPayload<object>): TransmissionRow {
    return {
      id: r.id as UUID,
      submissionId: r.submissionId as UUID,
      ...(r.packageId ? { packageId: r.packageId as UUID } : {}),
      ...(r.dossierId ? { dossierId: r.dossierId as UUID } : {}),
      channel: fromDbChannel(r.channel),
      environment: r.environment,
      mode: r.mode,
      attempt: r.attempt,
      idempotencyKey: r.idempotencyKey,
      status: r.status,
      queuedAt: r.queuedAt,
      ...(r.sentAt ? { sentAt: r.sentAt } : {}),
      ...(r.messageId ? { messageId: r.messageId } : {}),
      ...(r.mic ? { mic: r.mic } : {}),
      ...(r.e2bBatchNumber ? { e2bBatchNumber: r.e2bBatchNumber } : {}),
      ...(r.coreId ? { coreId: r.coreId } : {}),
      ...(r.hcOfficialReceiptAt ? { hcOfficialReceiptAt: r.hcOfficialReceiptAt } : {}),
      ...(r.deemedReceiptDate ? { deemedReceiptDate: fromDate(r.deemedReceiptDate) } : {}),
      ...(r.lastErrorCode ? { lastErrorCode: r.lastErrorCode } : {}),
      ...(r.nextRetryAt ? { nextRetryAt: r.nextRetryAt } : {}),
      initiatedById: r.initiatedById as UUID,
      ...(r.fallbackOfId ? { fallbackOfId: r.fallbackOfId as UUID } : {}),
      ...(r.outageId ? { outageId: r.outageId as UUID } : {}),
      ...(r.artifactRef ? { artifactRef: r.artifactRef } : {}),
      ...(r.artifactSha256 ? { artifactSha256: r.artifactSha256 } : {}),
    };
  }
  private transmissionData(row: TransmissionRow) {
    return {
      submissionId: row.submissionId,
      packageId: row.packageId ?? null,
      dossierId: row.dossierId ?? null,
      channel: toDbChannel(row.channel),
      environment: row.environment,
      mode: row.mode,
      attempt: row.attempt,
      idempotencyKey: row.idempotencyKey,
      status: row.status,
      queuedAt: row.queuedAt,
      sentAt: row.sentAt ?? null,
      messageId: row.messageId ?? null,
      mic: row.mic ?? null,
      e2bBatchNumber: row.e2bBatchNumber ?? null,
      coreId: row.coreId ?? null,
      hcOfficialReceiptAt: row.hcOfficialReceiptAt ?? null,
      deemedReceiptDate: toDate(row.deemedReceiptDate),
      lastErrorCode: row.lastErrorCode ?? null,
      nextRetryAt: row.nextRetryAt ?? null,
      initiatedById: row.initiatedById,
      fallbackOfId: row.fallbackOfId ?? null,
      outageId: row.outageId ?? null,
      artifactRef: row.artifactRef ?? null,
      artifactSha256: row.artifactSha256 ?? null,
    };
  }
  async getTransmission(id: UUID) {
    const r = await this.db.m6Transmission.findUnique({ where: { id } });
    return r ? this.transmission(r) : undefined;
  }
  async findTransmissionByIdempotencyKey(key: string) {
    const r = await this.db.m6Transmission.findUnique({ where: { idempotencyKey: key } });
    return r ? this.transmission(r) : undefined;
  }
  async findTransmissionByMessageId(messageId: string) {
    const r = await this.db.m6Transmission.findFirst({ where: { messageId } });
    return r ? this.transmission(r) : undefined;
  }
  async findTransmissionByCoreId(coreId: string) {
    const r = await this.db.m6Transmission.findFirst({ where: { coreId } });
    return r ? this.transmission(r) : undefined;
  }
  async findTransmissionByE2bBatch(batchNumber: string) {
    const r = await this.db.m6Transmission.findFirst({ where: { e2bBatchNumber: batchNumber } });
    return r ? this.transmission(r) : undefined;
  }
  async listTransmissions(filter: {
    submissionId?: UUID;
    dossierId?: UUID;
    status?: M6TransmissionStatus[];
  }) {
    const rows = await this.db.m6Transmission.findMany({
      where: {
        ...(filter.submissionId ? { submissionId: filter.submissionId } : {}),
        ...(filter.dossierId ? { dossierId: filter.dossierId } : {}),
        ...(filter.status ? { status: { in: filter.status } } : {}),
      },
      orderBy: { queuedAt: 'asc' },
    });
    return rows.map((r) => this.transmission(r));
  }
  async insertTransmission(tctx: TxRequestContext, row: TransmissionRow) {
    await this.guarded(
      () =>
        this.tx(tctx).m6Transmission.create({
          data: { id: row.id, ...this.transmissionData(row) },
        }),
      { transmissionId: row.id },
    );
  }
  async updateTransmission(tctx: TxRequestContext, row: TransmissionRow) {
    await this.guarded(
      () =>
        this.tx(tctx).m6Transmission.update({
          where: { id: row.id },
          data: this.transmissionData(row),
        }),
      { transmissionId: row.id },
    );
  }

  // ───────────── Accusés et preuves ─────────────

  private ack(r: Prisma.M6AcknowledgementGetPayload<object>): AcknowledgementRow {
    return {
      id: r.id as UUID,
      ...(r.transmissionId ? { transmissionId: r.transmissionId as UUID } : {}),
      type: r.type,
      receivedAt: r.receivedAt,
      rawRef: r.rawRef,
      rawSha256: r.rawSha256,
      parsed: r.parsed as AcknowledgementRow['parsed'],
      ...(r.messageId ? { messageId: r.messageId } : {}),
      ...(r.coreId ? { coreId: r.coreId } : {}),
      ...(r.officialTimestamp ? { officialTimestamp: r.officialTimestamp } : {}),
      ...(r.ackCode ? { ackCode: r.ackCode as M6E2bAckCode } : {}),
      ...(r.matchMethod ? { matchMethod: r.matchMethod as M6AckMatchMethod } : {}),
      ...(r.matchedById ? { matchedById: r.matchedById as UUID } : {}),
    };
  }
  async insertAcknowledgement(tctx: TxRequestContext, row: AcknowledgementRow) {
    await this.tx(tctx).m6Acknowledgement.create({
      data: {
        id: row.id,
        transmissionId: row.transmissionId ?? null,
        type: row.type,
        receivedAt: row.receivedAt,
        rawRef: row.rawRef,
        rawSha256: row.rawSha256,
        parsed: row.parsed,
        messageId: row.messageId ?? null,
        coreId: row.coreId ?? null,
        officialTimestamp: row.officialTimestamp ?? null,
        ackCode: row.ackCode ?? null,
        matchMethod: row.matchMethod ?? null,
        matchedById: row.matchedById ?? null,
      },
    });
  }
  async matchAcknowledgement(
    tctx: TxRequestContext,
    id: UUID,
    match: Pick<AcknowledgementRow, 'transmissionId' | 'matchMethod' | 'matchedById'>,
  ) {
    const n = await this.tx(tctx).m6Acknowledgement.updateMany({
      where: { id, transmissionId: null },
      data: {
        transmissionId: match.transmissionId ?? null,
        matchMethod: match.matchMethod ?? null,
        matchedById: match.matchedById ?? null,
      },
    });
    if (n.count !== 1) m6Fail('ACKNOWLEDGEMENT_ALREADY_MATCHED', { ackId: id });
  }
  async getAcknowledgement(id: UUID) {
    const r = await this.db.m6Acknowledgement.findUnique({ where: { id } });
    return r ? this.ack(r) : undefined;
  }
  async listAcknowledgements(transmissionId: UUID) {
    const rows = await this.db.m6Acknowledgement.findMany({
      where: { transmissionId },
      orderBy: { receivedAt: 'asc' },
    });
    return rows.map((r) => this.ack(r));
  }
  async insertProof(tctx: TxRequestContext, row: DeliveryProofRow) {
    await this.tx(tctx).m6DeliveryProof.create({
      data: { ...row, confirmationNumber: row.confirmationNumber ?? null },
    });
  }
  async listProofs(transmissionId: UUID) {
    const rows = await this.db.m6DeliveryProof.findMany({ where: { transmissionId } });
    return rows.map(
      (r): DeliveryProofRow => ({
        id: r.id as UUID,
        transmissionId: r.transmissionId as UUID,
        kind: r.kind,
        fileRef: r.fileRef,
        sha256: r.sha256,
        ...(r.confirmationNumber ? { confirmationNumber: r.confirmationNumber } : {}),
        capturedAt: r.capturedAt,
        capturedById: r.capturedById as UUID,
      }),
    );
  }

  // ───────────── Démarches, canaux, certificats ─────────────

  private enrollment(r: Prisma.M6ExternalEnrollmentGetPayload<object>): EnrollmentRow {
    return {
      id: r.id as UUID,
      kind: r.kind,
      ...(r.environment ? { environment: r.environment } : {}),
      status: r.status,
      ...(r.ownerPersonId ? { ownerPersonId: r.ownerPersonId as UUID } : {}),
      ...(r.startedAt ? { startedAt: r.startedAt } : {}),
      ...(r.testPassedAt ? { testPassedAt: r.testPassedAt } : {}),
      ...(r.productionAt ? { productionAt: r.productionAt } : {}),
      ...(r.expiresAt ? { expiresAt: r.expiresAt } : {}),
      evidenceDocumentIds: r.evidenceDocumentIds as UUID[],
      ...(r.notes ? { notes: r.notes } : {}),
    };
  }
  async listEnrollments() {
    return (await this.db.m6ExternalEnrollment.findMany()).map((r) => this.enrollment(r));
  }
  async getEnrollment(kind: M6EnrollmentKind, environment: M6Environment | undefined) {
    const r = await this.db.m6ExternalEnrollment.findFirst({
      where: { kind, environment: environment ?? null },
    });
    return r ? this.enrollment(r) : undefined;
  }
  async saveEnrollment(tctx: TxRequestContext, row: EnrollmentRow) {
    const data = {
      kind: row.kind,
      environment: row.environment ?? null,
      status: row.status,
      ownerPersonId: row.ownerPersonId ?? null,
      startedAt: row.startedAt ?? null,
      testPassedAt: row.testPassedAt ?? null,
      productionAt: row.productionAt ?? null,
      expiresAt: row.expiresAt ?? null,
      evidenceDocumentIds: row.evidenceDocumentIds,
      notes: row.notes ?? null,
    };
    await this.tx(tctx).m6ExternalEnrollment.upsert({
      where: { id: row.id },
      create: { id: row.id, ...data },
      update: data,
    });
  }

  private channel(r: Prisma.M6ChannelConfigGetPayload<object>): ChannelConfigRow {
    return {
      id: r.id as UUID,
      channel: fromDbChannel(r.channel),
      authority: r.authority as SubmissionAuthority,
      environment: r.environment,
      mode: r.mode,
      enabled: r.enabled,
      ...(r.endpointUrl ? { endpointUrl: r.endpointUrl } : {}),
      ...(r.as2LocalId ? { as2LocalId: r.as2LocalId } : {}),
      ...(r.as2PartnerId ? { as2PartnerId: r.as2PartnerId } : {}),
      ...(r.routingHeaders
        ? { routingHeaders: r.routingHeaders as unknown as Record<string, string> }
        : {}),
      ...(r.certificateId ? { certificateId: r.certificateId as UUID } : {}),
      ...(r.partnerCertificateId ? { partnerCertificateId: r.partnerCertificateId as UUID } : {}),
      ...(r.validationRecordId ? { validationRecordId: r.validationRecordId } : {}),
      ...(r.recipients && typeof r.recipients === 'object'
        ? { recipients: r.recipients as { emails?: string[]; faxNumbers?: string[] } }
        : {}),
      ...(r.portalUrl ? { portalUrl: r.portalUrl } : {}),
      ...(r.approvedById ? { approvedById: r.approvedById as UUID } : {}),
      ...(r.approvedAt ? { approvedAt: r.approvedAt } : {}),
      ...(r.qaApprovedById ? { qaApprovedById: r.qaApprovedById as UUID } : {}),
      ...(r.qaApprovedAt ? { qaApprovedAt: r.qaApprovedAt } : {}),
      healthStatus: r.healthStatus,
    };
  }
  async listChannels() {
    return (await this.db.m6ChannelConfig.findMany()).map((r) => this.channel(r));
  }
  async getChannel(id: UUID) {
    const r = await this.db.m6ChannelConfig.findUnique({ where: { id } });
    return r ? this.channel(r) : undefined;
  }
  async findChannel(
    channel: SubmissionChannel,
    authority: SubmissionAuthority,
    environment: M6Environment,
  ) {
    const r = await this.db.m6ChannelConfig.findUnique({
      where: {
        channel_authority_environment: { channel: toDbChannel(channel), authority, environment },
      },
    });
    return r ? this.channel(r) : undefined;
  }
  async saveChannel(tctx: TxRequestContext, row: ChannelConfigRow) {
    const data = {
      channel: toDbChannel(row.channel),
      authority: row.authority,
      environment: row.environment,
      mode: row.mode,
      enabled: row.enabled,
      endpointUrl: row.endpointUrl ?? null,
      as2LocalId: row.as2LocalId ?? null,
      as2PartnerId: row.as2PartnerId ?? null,
      routingHeaders: row.routingHeaders ?? Prisma.DbNull,
      certificateId: row.certificateId ?? null,
      partnerCertificateId: row.partnerCertificateId ?? null,
      validationRecordId: row.validationRecordId ?? null,
      recipients: row.recipients ?? Prisma.DbNull,
      portalUrl: row.portalUrl ?? null,
      approvedById: row.approvedById ?? null,
      approvedAt: row.approvedAt ?? null,
      qaApprovedById: row.qaApprovedById ?? null,
      qaApprovedAt: row.qaApprovedAt ?? null,
      healthStatus: row.healthStatus,
    };
    await this.tx(tctx).m6ChannelConfig.upsert({
      where: { id: row.id },
      create: { id: row.id, ...data },
      update: data,
    });
  }

  private certificate(r: Prisma.M6CertificateGetPayload<object>): CertificateRow {
    return {
      id: r.id as UUID,
      purpose: r.purpose,
      environment: r.environment,
      subjectDn: r.subjectDn,
      issuerDn: r.issuerDn,
      serialNumber: r.serialNumber,
      fingerprintSha256: r.fingerprintSha256,
      notBefore: r.notBefore,
      notAfter: r.notAfter,
      ...(r.keyVaultRef ? { keyVaultRef: r.keyVaultRef } : {}),
      publicCertRef: r.publicCertRef,
      status: r.status,
    };
  }
  async getCertificate(id: UUID) {
    const r = await this.db.m6Certificate.findUnique({ where: { id } });
    return r ? this.certificate(r) : undefined;
  }
  async listCertificates() {
    return (await this.db.m6Certificate.findMany()).map((r) => this.certificate(r));
  }
  async insertCertificate(tctx: TxRequestContext, row: CertificateRow) {
    await this.guarded(() =>
      this.tx(tctx).m6Certificate.create({
        data: { ...row, keyVaultRef: row.keyVaultRef ?? null },
      }),
    );
  }
  async updateCertificate(tctx: TxRequestContext, row: CertificateRow) {
    await this.tx(tctx).m6Certificate.update({
      where: { id: row.id },
      data: { ...row, keyVaultRef: row.keyVaultRef ?? null },
    });
  }

  // ───────────── Suite M6 (lots M6-03 à M6-26) ─────────────

  async listSubmissions() {
    const rows = await this.db.submission.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((r) => this.submission(r));
  }
  private dossierRow(r: Prisma.M6DossierGetPayload<object>): DossierRow {
    return {
      id: r.id as UUID,
      dossierCode: r.dossierCode,
      format: r.format,
      kind: r.kind,
      ...(r.productId ? { productId: r.productId as UUID } : {}),
      ...(r.lastSequence !== null ? { lastSequence: r.lastSequence } : {}),
      ...(r.nextSequence !== null ? { nextSequence: r.nextSequence } : {}),
      ...(r.convertedFromId ? { convertedFromId: r.convertedFromId as UUID } : {}),
      status: r.status as DossierRow['status'],
      createdAt: r.createdAt,
    };
  }
  async listDossiers() {
    const rows = await this.db.m6Dossier.findMany({ orderBy: { dossierCode: 'asc' } });
    return rows.map((r) => this.dossierRow(r));
  }
  async findDossierByCode(code: string) {
    const r = await this.db.m6Dossier.findUnique({ where: { dossierCode: code } });
    return r ? this.dossierRow(r) : undefined;
  }
  async updateDossier(tctx: TxRequestContext, row: DossierRow) {
    await this.guarded(() =>
      this.tx(tctx).m6Dossier.update({
        where: { id: row.id },
        data: {
          dossierCode: row.dossierCode,
          format: row.format,
          kind: row.kind,
          productId: row.productId ?? null,
          lastSequence: row.lastSequence ?? null,
          nextSequence: row.nextSequence ?? null,
          convertedFromId: row.convertedFromId ?? null,
          status: row.status,
        },
      }),
    );
  }

  async getCompanyProfile() {
    const r = await this.db.m6CompanyProfile.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!r) return undefined;
    return {
      id: r.id as UUID,
      organizationId: r.organizationId as UUID,
      ...(r.hcCompanyId ? { hcCompanyId: r.hcCompanyId } : {}),
      ...(r.repCoDocumentVersionId
        ? { repCoDocumentVersionId: r.repCoDocumentVersionId as UUID }
        : {}),
      ...(r.repCoLastSentAt ? { repCoLastSentAt: r.repCoLastSentAt } : {}),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    } satisfies CompanyProfileRow;
  }
  async saveCompanyProfile(tctx: TxRequestContext, row: CompanyProfileRow) {
    const data = {
      organizationId: row.organizationId,
      hcCompanyId: row.hcCompanyId ?? null,
      repCoDocumentVersionId: row.repCoDocumentVersionId ?? null,
      repCoLastSentAt: row.repCoLastSentAt ?? null,
    };
    await this.guarded(() =>
      this.tx(tctx).m6CompanyProfile.upsert({
        where: { id: row.id },
        create: { id: row.id, createdAt: row.createdAt, ...data },
        update: data,
      }),
    );
  }
  private contact(r: Prisma.M6RegulatoryContactGetPayload<object>): ContactRow {
    return {
      id: r.id as UUID,
      companyProfileId: r.companyProfileId as UUID,
      ...(r.personId ? { personId: r.personId as UUID } : {}),
      role: r.role as M6ContactRole,
      ...(r.authority ? { authority: r.authority as SubmissionAuthority } : {}),
      fullName: r.fullName,
      email: r.email,
      ...(r.phone ? { phone: r.phone } : {}),
      ...(r.fax ? { fax: r.fax } : {}),
      validFrom: r.validFrom,
      ...(r.validTo ? { validTo: r.validTo } : {}),
      ...(r.deletedAt ? { deletedAt: r.deletedAt } : {}),
      ...(r.deletedReason ? { deletedReason: r.deletedReason } : {}),
    };
  }
  async listContacts(profileId: UUID, includeDeleted = false) {
    const rows = await this.db.m6RegulatoryContact.findMany({
      where: { companyProfileId: profileId, ...(includeDeleted ? {} : { deletedAt: null }) },
      orderBy: [{ role: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => this.contact(r));
  }
  async getContact(id: UUID) {
    const r = await this.db.m6RegulatoryContact.findUnique({ where: { id } });
    return r ? this.contact(r) : undefined;
  }
  async saveContact(tctx: TxRequestContext, row: ContactRow) {
    const data = {
      companyProfileId: row.companyProfileId,
      personId: row.personId ?? null,
      role: row.role,
      authority: row.authority ?? null,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone ?? null,
      fax: row.fax ?? null,
      validFrom: row.validFrom,
      validTo: row.validTo ?? null,
      deletedAt: row.deletedAt ?? null,
      deletedReason: row.deletedReason ?? null,
    };
    await this.guarded(() =>
      this.tx(tctx).m6RegulatoryContact.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      }),
    );
  }

  private dossierIdRequest(r: Prisma.M6DossierIdRequestGetPayload<object>): DossierIdRequestRow {
    return {
      id: r.id as UUID,
      ...(r.productId ? { productId: r.productId as UUID } : {}),
      plannedFilingDate: fromDate(r.plannedFilingDate),
      ...(r.requestDocVersionId ? { requestDocVersionId: r.requestDocVersionId as UUID } : {}),
      ...(r.sentSubmissionId ? { sentSubmissionId: r.sentSubmissionId as UUID } : {}),
      ...(r.assignedDossierId ? { assignedDossierId: r.assignedDossierId as UUID } : {}),
      status: r.status as M6DossierIdRequestStatus,
      createdAt: r.createdAt,
    };
  }
  async listDossierIdRequests() {
    const rows = await this.db.m6DossierIdRequest.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((r) => this.dossierIdRequest(r));
  }
  async getDossierIdRequest(id: UUID) {
    const r = await this.db.m6DossierIdRequest.findUnique({ where: { id } });
    return r ? this.dossierIdRequest(r) : undefined;
  }
  async saveDossierIdRequest(tctx: TxRequestContext, row: DossierIdRequestRow) {
    const data = {
      productId: row.productId ?? null,
      plannedFilingDate: toDate(row.plannedFilingDate) as Date,
      requestDocVersionId: row.requestDocVersionId ?? null,
      sentSubmissionId: row.sentSubmissionId ?? null,
      assignedDossierId: row.assignedDossierId ?? null,
      status: row.status,
    };
    await this.guarded(() =>
      this.tx(tctx).m6DossierIdRequest.upsert({
        where: { id: row.id },
        create: { id: row.id, createdAt: row.createdAt, ...data },
        update: data,
      }),
    );
  }

  async insertValidationRun(
    tctx: TxRequestContext,
    run: ValidationRunRow,
    findings: ValidationFindingRow[],
  ) {
    const tx = this.tx(tctx);
    await this.guarded(async () => {
      await tx.m6ValidationRun.create({
        data: {
          id: run.id,
          packageId: run.packageId,
          rulesetCode: run.rulesetCode,
          rulesetVersion: run.rulesetVersion,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt ?? null,
          errorCount: run.errorCount,
          warningCount: run.warningCount,
          result: run.result,
          reportDocumentVersionId: run.reportDocumentVersionId ?? null,
        },
      });
      if (findings.length) {
        await tx.m6ValidationFinding.createMany({
          data: findings.map((f) => ({
            id: f.id,
            runId: f.runId,
            ruleCode: f.ruleCode,
            severity: f.severity,
            filePath: f.filePath ?? null,
            messageKey: f.messageKey,
            messageParams: f.messageParams ?? Prisma.JsonNull,
          })),
        });
      }
    });
  }
  private finding(r: Prisma.M6ValidationFindingGetPayload<object>): ValidationFindingRow {
    return {
      id: r.id as UUID,
      runId: r.runId as UUID,
      ruleCode: r.ruleCode,
      severity: r.severity,
      ...(r.filePath ? { filePath: r.filePath } : {}),
      messageKey: r.messageKey,
      ...(r.messageParams && typeof r.messageParams === 'object'
        ? { messageParams: r.messageParams as Record<string, string | number> }
        : {}),
      ...(r.acceptedById ? { acceptedById: r.acceptedById as UUID } : {}),
      ...(r.acceptedReason ? { acceptedReason: r.acceptedReason } : {}),
    };
  }
  async listValidationRuns(packageId: UUID) {
    const rows = await this.db.m6ValidationRun.findMany({
      where: { packageId },
      include: { findings: { orderBy: { id: 'asc' } } },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(({ findings, ...r }) => ({
      run: {
        id: r.id as UUID,
        packageId: r.packageId as UUID,
        rulesetCode: r.rulesetCode as M6RulesetCode,
        rulesetVersion: r.rulesetVersion,
        startedAt: r.startedAt,
        ...(r.finishedAt ? { finishedAt: r.finishedAt } : {}),
        errorCount: r.errorCount,
        warningCount: r.warningCount,
        result: r.result as 'pass' | 'fail',
        ...(r.reportDocumentVersionId
          ? { reportDocumentVersionId: r.reportDocumentVersionId as UUID }
          : {}),
      } satisfies ValidationRunRow,
      findings: findings.map((f) => this.finding(f)),
    }));
  }
  async getFinding(id: UUID) {
    const r = await this.db.m6ValidationFinding.findUnique({ where: { id } });
    return r ? this.finding(r) : undefined;
  }
  async acceptFinding(
    tctx: TxRequestContext,
    id: UUID,
    accepted: { acceptedById: UUID; acceptedReason: string },
  ) {
    await this.guarded(() =>
      this.tx(tctx).m6ValidationFinding.update({ where: { id }, data: accepted }),
    );
  }

  private outage(r: Prisma.M6ChannelOutageGetPayload<object>): OutageRow {
    return {
      id: r.id as UUID,
      channel: fromDbChannel(r.channel),
      ...(r.authority ? { authority: r.authority as SubmissionAuthority } : {}),
      startedAt: r.startedAt,
      ...(r.endedAt ? { endedAt: r.endedAt } : {}),
      source: r.source as M6OutageSource,
      declaredById: r.declaredById as UUID,
      description: r.description,
      ...(r.externalRef ? { externalRef: r.externalRef } : {}),
    };
  }
  async listOutages() {
    const rows = await this.db.m6ChannelOutage.findMany({ orderBy: { startedAt: 'desc' } });
    return rows.map((r) => this.outage(r));
  }
  async getOutage(id: UUID) {
    const r = await this.db.m6ChannelOutage.findUnique({ where: { id } });
    return r ? this.outage(r) : undefined;
  }
  async saveOutage(tctx: TxRequestContext, row: OutageRow) {
    const data = {
      channel: toDbChannel(row.channel),
      authority: row.authority ?? null,
      startedAt: row.startedAt,
      endedAt: row.endedAt ?? null,
      source: row.source,
      declaredById: row.declaredById,
      description: row.description,
      externalRef: row.externalRef ?? null,
    };
    await this.guarded(() =>
      this.tx(tctx).m6ChannelOutage.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      }),
    );
  }

  private reconciliation(r: Prisma.M6ReconciliationGetPayload<object>): ReconciliationRow {
    const rec = r as typeof r & { reviewSignatureId?: string | null };
    return {
      id: r.id as UUID,
      runAt: r.runAt,
      periodFrom: r.periodFrom,
      periodTo: r.periodTo,
      checkedCount: r.checkedCount,
      anomalies: r.anomalies as { transmissionId: UUID; code: M6ReconciliationAnomalyCode }[],
      ...(r.reviewedById ? { reviewedById: r.reviewedById as UUID } : {}),
      ...(r.reviewedAt ? { reviewedAt: r.reviewedAt } : {}),
      ...(rec.reviewSignatureId ? { reviewSignatureId: rec.reviewSignatureId as UUID } : {}),
    };
  }
  async listReconciliations() {
    const rows = await this.db.m6Reconciliation.findMany({ orderBy: { runAt: 'desc' } });
    return rows.map((r) => this.reconciliation(r));
  }
  async getReconciliation(id: UUID) {
    const r = await this.db.m6Reconciliation.findUnique({ where: { id } });
    return r ? this.reconciliation(r) : undefined;
  }
  async saveReconciliation(tctx: TxRequestContext, row: ReconciliationRow) {
    const data = {
      runAt: row.runAt,
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      checkedCount: row.checkedCount,
      anomalies: row.anomalies as unknown as Prisma.InputJsonValue,
      reviewedById: row.reviewedById ?? null,
      reviewedAt: row.reviewedAt ?? null,
      reviewSignatureId: row.reviewSignatureId ?? null,
    };
    await this.guarded(() =>
      this.tx(tctx).m6Reconciliation.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      }),
    );
  }

  async listRepVersions() {
    const rows = await this.db.m6RepVersionObservation.findMany({ orderBy: { observedAt: 'asc' } });
    return rows.map(
      (r): RepVersionRow => ({
        id: r.id as UUID,
        template: r.template as RepVersionRow['template'],
        version: r.version,
        observedAt: r.observedAt,
        source: r.source as RepVersionRow['source'],
        ...(r.sourceSha256 ? { sourceSha256: r.sourceSha256 } : {}),
        changed: r.changed,
        ...(r.taskId ? { taskId: r.taskId as UUID } : {}),
      }),
    );
  }
  async insertRepVersion(tctx: TxRequestContext, row: RepVersionRow) {
    await this.guarded(() =>
      this.tx(tctx).m6RepVersionObservation.create({
        data: {
          id: row.id,
          template: row.template,
          version: row.version,
          observedAt: row.observedAt,
          source: row.source,
          sourceSha256: row.sourceSha256 ?? null,
          changed: row.changed,
          taskId: row.taskId ?? null,
        },
      }),
    );
  }

  async listUnmatchedAcknowledgements() {
    const rows = await this.db.m6Acknowledgement.findMany({
      where: { transmissionId: null },
      orderBy: { receivedAt: 'asc' },
    });
    return rows.map((r) => this.ack(r));
  }
}
