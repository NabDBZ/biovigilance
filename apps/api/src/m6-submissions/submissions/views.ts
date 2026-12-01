/**
 * Projections des enregistrements de M6 vers les vues de l'API (`packages/contracts/src/m6`).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import type {
  M6DeliveryMode,
  M6PackageSummary,
  M6SubmissionView,
  M6TransmissionView,
} from '@biovigil/contracts/m6';
import type {
  AcknowledgementRow,
  DeliveryProofRow,
  PackageRow,
  SubmissionRequestRow,
  SubmissionRow,
  TransmissionRow,
} from '../store/model.js';

/** Résumé d'un paquet. */
export function packageSummary(p: PackageRow): M6PackageSummary {
  return {
    id: p.id,
    submissionId: p.submissionId,
    packageVersion: p.packageVersion,
    status: p.status,
    ...(p.dossierId ? { dossierId: p.dossierId } : {}),
    ...(p.format ? { format: p.format } : {}),
    ...(p.sequence ? { sequence: p.sequence } : {}),
    ...(p.archiveSha256 ? { archiveSha256: p.archiveSha256 } : {}),
    totalBytes: p.totalBytes,
    fileCount: p.fileCount,
    ...(p.signatureId ? { signatureId: p.signatureId } : {}),
    ...(p.lockedAt ? { lockedAt: p.lockedAt.toISOString() } : {}),
    createdAt: p.createdAt.toISOString(),
  };
}

/** Vue d'une soumission. */
export function submissionView(
  s: SubmissionRow,
  r: SubmissionRequestRow,
  extra: {
    deliveryMode: M6DeliveryMode;
    currentPackageId?: UUID;
    latest?: TransmissionRow;
    updatedAt?: Date;
  },
): M6SubmissionView {
  return {
    id: s.id,
    authority: s.authority,
    channel: s.channel,
    payloadDocumentVersionIds: s.payloadDocumentVersionIds,
    ...(s.dossierId ? { dossierId: s.dossierId } : {}),
    ...(s.sequence ? { sequence: s.sequence } : {}),
    status: s.status,
    sourceModule: s.sourceModule,
    sourceRef: s.sourceRef,
    ...(s.deadlineId ? { deadlineId: s.deadlineId } : {}),
    ...(s.sentAt ? { sentAt: s.sentAt.toISOString() } : {}),
    ...(s.ackReceivedAt ? { ackReceivedAt: s.ackReceivedAt.toISOString() } : {}),
    ...(s.hcOfficialReceiptAt ? { hcOfficialReceiptAt: s.hcOfficialReceiptAt.toISOString() } : {}),
    ...(s.deemedReceiptDate ? { deemedReceiptDate: s.deemedReceiptDate } : {}),
    ...(r.sourceEntity ? { sourceEntity: r.sourceEntity } : {}),
    ...(r.icsrMessageId ? { icsrMessageId: r.icsrMessageId } : {}),
    ...(r.submittedSignatureId ? { submittedSignatureId: r.submittedSignatureId } : {}),
    deliveryMode: extra.deliveryMode,
    ...(extra.currentPackageId ? { currentPackageId: extra.currentPackageId } : {}),
    ...(extra.latest
      ? { latestTransmissionId: extra.latest.id, latestTransmissionStatus: extra.latest.status }
      : {}),
    createdAt: s.createdAt.toISOString(),
    updatedAt: (extra.updatedAt ?? s.createdAt).toISOString(),
  };
}

/** Vue d'une transmission. */
export function transmissionView(t: TransmissionRow): M6TransmissionView {
  return {
    id: t.id,
    submissionId: t.submissionId,
    ...(t.packageId ? { packageId: t.packageId } : {}),
    channel: t.channel,
    environment: t.environment,
    mode: t.mode,
    attempt: t.attempt,
    status: t.status,
    queuedAt: t.queuedAt.toISOString(),
    ...(t.sentAt ? { sentAt: t.sentAt.toISOString() } : {}),
    ...(t.messageId ? { messageId: t.messageId } : {}),
    ...(t.coreId ? { coreId: t.coreId } : {}),
    ...(t.hcOfficialReceiptAt ? { hcOfficialReceiptAt: t.hcOfficialReceiptAt.toISOString() } : {}),
    ...(t.deemedReceiptDate ? { deemedReceiptDate: t.deemedReceiptDate } : {}),
    ...(t.lastErrorCode ? { lastErrorCode: t.lastErrorCode } : {}),
    ...(t.nextRetryAt ? { nextRetryAt: t.nextRetryAt.toISOString() } : {}),
    initiatedById: t.initiatedById,
    ...(t.fallbackOfId ? { fallbackOfId: t.fallbackOfId } : {}),
    ...(t.outageId ? { outageId: t.outageId } : {}),
  };
}

/** Vue d'un accusé (le contenu brut reste en WORM). */
export function acknowledgementView(a: AcknowledgementRow) {
  return {
    id: a.id,
    ...(a.transmissionId ? { transmissionId: a.transmissionId } : {}),
    type: a.type,
    receivedAt: a.receivedAt.toISOString(),
    rawSha256: a.rawSha256,
    ...(a.messageId ? { messageId: a.messageId } : {}),
    ...(a.coreId ? { coreId: a.coreId } : {}),
    ...(a.officialTimestamp ? { officialTimestamp: a.officialTimestamp.toISOString() } : {}),
    ...(a.ackCode ? { ackCode: a.ackCode } : {}),
    ...(a.matchMethod ? { matchMethod: a.matchMethod } : {}),
    ...(a.matchedById ? { matchedById: a.matchedById } : {}),
  };
}

/** Vue d'une preuve d'envoi. */
export function proofView(p: DeliveryProofRow) {
  return {
    id: p.id,
    transmissionId: p.transmissionId,
    kind: p.kind,
    fileId: p.fileRef,
    sha256: p.sha256,
    ...(p.confirmationNumber ? { confirmationNumber: p.confirmationNumber } : {}),
    capturedAt: p.capturedAt.toISOString(),
    capturedById: p.capturedById,
  };
}
