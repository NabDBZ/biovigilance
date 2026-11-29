/**
 * Vues des rapports (contrat `m2ReportSchema`).
 *
 * @packageDocumentation
 */
import type { ReportRecord } from '../store/model.js';

/** Vue d'un rapport. */
export function reportView(r: ReportRecord) {
  return {
    id: r.id,
    number: r.number,
    type: r.type,
    scheduleId: r.scheduleId,
    substanceId: r.substanceId,
    presentationIds: r.presentationIds,
    format: r.format,
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    dataLockedAt: r.dataLockedAt,
    status: r.status,
    documentId: r.documentId,
    finalVersionId: r.finalVersionId,
    noteToReviewerVersionId: r.noteToReviewerVersionId,
    rsiDocumentVersionId: r.rsiDocumentVersionId,
    licensorPbrerAttachmentId: r.licensorPbrerAttachmentId,
    foreignReviewAttachmentIds: r.foreignReviewAttachmentIds,
    sigChangeConclusion: r.sigChangeConclusion,
    sigChangeRationale: r.sigChangeRationale,
    language: r.language as 'fr' | 'en',
    hcRequestId: r.hcRequestId,
    submissionId: r.submissionId,
    retentionUntil: r.retentionUntil,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}
