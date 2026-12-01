/**
 * Accusés (lot M6-14 côté API ; §3.1 étapes 10-12, §3.3) : conservation du brut en WORM
 * (25 ans, REQ-M6-036), enregistrement `M6Acknowledgement`, rapprochement automatique (Message-ID,
 * Core ID, lot E2B) ou manuel, et transitions de la transmission :
 *
 * | Accusé | Transition | Événements |
 * |---|---|---|
 * | MDN (signature et MIC vérifiés) | `sent_awaiting_mdn` → `mdn_received` | `submission.ack.received` |
 * | MDN en erreur | → `failed_transport` (sans reprise : réception par le partenaire) | `submission.transmission.failed` |
 * | accusé FDA | `mdn_received` → `gateway_ack` (Core ID) | `submission.ack.received` |
 * | *ACK Receipt* HC | `gateway_ack`/`manual_recorded` → `hc_receipt_received` | `submission.receipt.confirmed` (INT-03) |
 * | rapport d'échec HC | `hc_receipt_received` → `hc_validation_failed` + paquet v+1 `draft` | `submission.hc.validation_rejected` |
 * | ACK E2B `AA` | `mdn_received` → `accepted` | `submission.e2b.ack_received`, `submission.receipt.confirmed` |
 * | ACK E2B `AE`/`AR` | `mdn_received` → `rejected` | `submission.e2b.ack_received` (consommé par M1) |
 *
 * Le module propriétaire de l'échéance amont appelle ensuite `deadlines.markMet` (INT-03) ; M6 ne
 * marque jamais l'échéance d'un autre module.
 *
 * @packageDocumentation
 */
import type { M6DeadlineHooks } from '../deadlines/deadlines.service.js';
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M6_SUBMISSION_SOURCE_MODULES,
  m6MatchAcknowledgementBodySchema,
  submissionAckReceived,
  submissionE2bAckReceived,
  submissionHcValidationRejected,
  submissionReceiptConfirmed,
  submissionTransmissionFailed,
  type M6AckMatchMethod,
  type M6SubmissionSourceModule,
} from '@biovigil/contracts/m6';
import {
  analyzeAckPayload,
  analyzeMdn,
  deemedReceiptDate,
  type AnalyzedAck,
  type As2Mdn,
} from '@biovigil/gateway';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  readAll,
  sha256Hex,
  type M6Platform,
} from '../common/platform.js';
import type { AcknowledgementRow, PackageRow, TransmissionRow } from '../store/model.js';
import { serviceAccountModule } from '../submissions/submission.service.js';
import type { M6Store } from '../store/store.js';

/** Module source admis par l'événement `submission.receipt.confirmed`. */
function isSourceModule(m: string): m is M6SubmissionSourceModule {
  return (M6_SUBMISSION_SOURCE_MODULES as readonly string[]).includes(m);
}

/** Conservation des preuves de transmission : 25 ans (REQ-M6-036). */
const RETENTION_YEARS = 25;

/** Résultat de l'ingestion d'un accusé. */
export interface IngestedAck {
  ack: AcknowledgementRow;
  transmission?: TransmissionRow;
}

/** Service des accusés. */
export class AckService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  private deadlineHooks?: M6DeadlineHooks;

  /** Crochets d'échéance (M6-22). */
  setDeadlineHooks(h: M6DeadlineHooks): void {
    this.deadlineHooks = h;
  }

  private retainUntil(): string {
    const d = this.p.clock.now();
    return new Date(
      Date.UTC(d.getUTCFullYear() + RETENTION_YEARS, d.getUTCMonth(), d.getUTCDate()),
    ).toISOString();
  }

  /** Rapprochement automatique. */
  private async autoMatch(
    a: AnalyzedAck,
  ): Promise<{ t?: TransmissionRow; method?: M6AckMatchMethod }> {
    if ((a.type === 'as2_mdn' || a.type === 'fda_ack') && a.messageId) {
      const t = await this.store.findTransmissionByMessageId(a.messageId);
      if (t) return { t, method: 'message_id' };
    }
    if (
      (a.type === 'hc_ack_receipt' || a.type === 'hc_validation_report' || a.type === 'fda_ack') &&
      a.coreId
    ) {
      const t = await this.store.findTransmissionByCoreId(a.coreId);
      if (t) return { t, method: 'core_id' };
    }
    if (a.type === 'e2b_ack' && a.e2bBatchNumber) {
      const t = await this.store.findTransmissionByE2bBatch(a.e2bBatchNumber);
      if (t) return { t, method: 'message_id' };
    }
    if (a.type === 'email_auto_reply' && a.messageId) {
      const t = await this.store.findTransmissionByMessageId(a.messageId);
      if (t) return { t, method: 'subject' };
    }
    return {};
  }

  /** MDN reçu (synchrone dans la réponse HTTP, ou asynchrone sur le récepteur). */
  async ingestMdn(ctx: RequestContext, mdn: As2Mdn, raw: Uint8Array): Promise<IngestedAck> {
    const t = mdn.originalMessageId
      ? await this.store.findTransmissionByMessageId(mdn.originalMessageId)
      : undefined;
    return this.ingest(ctx, analyzeMdn(mdn, t?.mic), raw, 'multipart/signed');
  }

  /** Accusé reçu (message AS2 asynchrone ou fichier importé). */
  async ingestPayload(
    ctx: RequestContext,
    input: {
      payload: Uint8Array;
      contentType?: string;
      raw?: Uint8Array;
      typeHint?: AnalyzedAck['type'];
    },
  ): Promise<IngestedAck> {
    const analyzed = analyzeAckPayload({
      payload: input.payload,
      ...(input.contentType ? { contentType: input.contentType } : {}),
      ...(input.typeHint ? { typeHint: input.typeHint } : {}),
    });
    return this.ingest(
      ctx,
      analyzed,
      input.raw ?? input.payload,
      input.contentType ?? 'application/octet-stream',
      // Message AS2 chiffré : le contenu déchiffré est aussi conservé (WORM) pour sa relecture
      // par le module source (`GET /acks/{id}/content`, décision 2026-11-29b).
      input.raw && input.raw !== input.payload ? input.payload : undefined,
      input.contentType,
    );
  }

  /**
   * `GET /acks/{id}/content` : contenu de l'accusé (déchiffré s'il est arrivé par AS2), pour le
   * compte de service du module source de la soumission ou un utilisateur habilité. Audité
   * (`export`).
   */
  async content(
    ctx: RequestContext,
    ackId: UUID,
  ): Promise<{ bytes: Uint8Array; mime: string; sha256: string }> {
    const ack = await this.store.getAcknowledgement(ackId);
    if (!ack) m6Fail('ACKNOWLEDGEMENT_NOT_FOUND', { ackId });
    const t = ack.transmissionId ? await this.store.getTransmission(ack.transmissionId) : undefined;
    const request = t ? await this.store.getRequestForSubmission(t.submissionId) : undefined;
    const caller = serviceAccountModule(ctx.actor);
    if (ctx.actor.kind === 'service') {
      if (!caller || !request || request.sourceModule !== caller) {
        m6Fail('SOURCE_MODULE_MISMATCH', { ackId });
      }
    } else {
      await this.p.authz.assert(ctx, 'm6.acknowledgement.manage');
    }
    const ref: UUID =
      typeof ack.parsed.payloadRef === 'string'
        ? (ack.parsed.payloadRef as UUID)
        : (ack.rawRef as UUID);
    const stored = await this.p.storage.get(ctx, ref);
    const bytes = await readAll(stored.stream);
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m6Ref('acknowledgement', ack.id),
        after: { fileId: ref, sha256: stored.sha256, decrypted: ref !== ack.rawRef },
      }),
    );
    return { bytes, mime: stored.mime, sha256: stored.sha256 };
  }

  /** `POST /acknowledgements/import` : fichier téléversé (ACK USP, PDF de rejet, `.eml`). */
  async importFile(
    ctx: RequestContext,
    file: { fileId: UUID; sha256: string },
    typeHint?: AnalyzedAck['type'],
  ): Promise<IngestedAck & { proposedTransmissionIds: UUID[] }> {
    await this.p.authz.assert(ctx, 'm6.acknowledgement.manage');
    const stored = await this.p.storage.get(ctx, file.fileId);
    const bytes = await readAll(stored.stream);
    if (sha256Hex(bytes) !== file.sha256) m6Fail('PACKAGE_HASH_MISMATCH', { fileId: file.fileId });
    const out = await this.ingestPayload(ctx, {
      payload: bytes,
      contentType: stored.mime,
      ...(typeHint ? { typeHint } : {}),
    });
    const proposed = out.transmission
      ? [out.transmission.id]
      : (
          await this.store.listTransmissions({
            status: [
              'manual_pending',
              'manual_recorded',
              'mdn_received',
              'gateway_ack',
              'hc_receipt_received',
            ],
          })
        ).map((t) => t.id);
    return { ...out, proposedTransmissionIds: proposed };
  }

  private async ingest(
    ctx: RequestContext,
    analyzed: AnalyzedAck,
    raw: Uint8Array,
    mime: string,
    decrypted?: Uint8Array,
    decryptedMime?: string,
  ): Promise<IngestedAck> {
    const stored = await this.p.storage.put(ctx, {
      bytes: raw,
      mime,
      filename: `m6-ack-${analyzed.type}.bin`,
      worm: { retainUntil: this.retainUntil() },
    });
    const payload = decrypted
      ? await this.p.storage.put(ctx, {
          bytes: decrypted,
          mime: decryptedMime ?? 'application/octet-stream',
          filename: `m6-ack-${analyzed.type}.payload`,
          worm: { retainUntil: this.retainUntil() },
        })
      : undefined;
    const match = await this.autoMatch(analyzed);
    return this.p.transactions.run(ctx, async (tctx) => {
      const ack: AcknowledgementRow = {
        id: newId(this.p.clock),
        ...(match.t ? { transmissionId: match.t.id, matchMethod: match.method } : {}),
        type: analyzed.type,
        receivedAt: this.p.clock.now(),
        rawRef: stored.fileId,
        rawSha256: stored.sha256,
        parsed: {
          ...analyzed.parsed,
          simulated: analyzed.simulated,
          ...(payload ? { payloadRef: payload.fileId } : {}),
        },
        ...(analyzed.messageId ? { messageId: analyzed.messageId } : {}),
        ...(analyzed.coreId ? { coreId: analyzed.coreId } : {}),
        ...(analyzed.officialTimestamp ? { officialTimestamp: analyzed.officialTimestamp } : {}),
        ...(analyzed.ackCode ? { ackCode: analyzed.ackCode } : {}),
      };
      await this.store.insertAcknowledgement(tctx, ack);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m6Ref('acknowledgement', ack.id),
        after: { type: ack.type, matched: Boolean(match.t), matchMethod: match.method ?? null },
        metadata: { rawSha256: ack.rawSha256, ...(match.t ? { transmissionId: match.t.id } : {}) },
      });
      await publish(this.p, tctx, submissionAckReceived, {
        ackId: ack.id,
        type: ack.type,
        ...(match.t ? { transmissionId: match.t.id } : {}),
        ...(ack.messageId ? { messageId: ack.messageId.slice(0, 500) } : {}),
        ...(ack.coreId ? { coreId: ack.coreId } : {}),
        ...(ack.officialTimestamp
          ? { officialTimestamp: ack.officialTimestamp.toISOString() }
          : {}),
      });
      const transmission = match.t ? await this.apply(tctx, ack, analyzed, match.t) : undefined;
      return { ack, ...(transmission ? { transmission } : {}) };
    });
  }

  /** `POST /acknowledgements/{id}/match` : rapprochement manuel (méthode `manual`, audité). */
  async match(ctx: RequestContext, ackId: UUID, raw: unknown): Promise<IngestedAck> {
    const body = parseM6Input(m6MatchAcknowledgementBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.acknowledgement.manage');
    const ack = await this.store.getAcknowledgement(ackId);
    if (!ack) m6Fail('ACKNOWLEDGEMENT_NOT_FOUND', { ackId });
    if (ack.transmissionId) m6Fail('ACKNOWLEDGEMENT_ALREADY_MATCHED', { ackId });
    const t = await this.store.getTransmission(body.transmissionId as UUID);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId: body.transmissionId });
    return this.p.transactions.run(ctx, async (tctx) => {
      const match = {
        transmissionId: t.id,
        matchMethod: 'manual' as const,
        matchedById: ctx.actor.id,
      };
      await this.store.matchAcknowledgement(tctx, ack.id, match);
      await audit(this.p, tctx, {
        action: 'link',
        entity: m6Ref('acknowledgement', ack.id),
        after: { transmissionId: t.id, matchMethod: 'manual' },
        ...(body.reason ? { reason: body.reason } : {}),
      });
      const analyzed: AnalyzedAck = {
        type: ack.type,
        ...(ack.coreId ? { coreId: ack.coreId } : {}),
        ...(ack.messageId ? { messageId: ack.messageId } : {}),
        ...(ack.officialTimestamp ? { officialTimestamp: ack.officialTimestamp } : {}),
        ...(ack.ackCode ? { ackCode: ack.ackCode } : {}),
        simulated: ack.parsed.simulated === true,
        parsed: ack.parsed,
      };
      const updated = { ...ack, ...match };
      const transmission = await this.apply(tctx, updated, analyzed, t);
      return { ack: updated, ...(transmission ? { transmission } : {}) };
    });
  }

  private payload(t: TransmissionRow, errorCode?: string) {
    return {
      transmissionId: t.id,
      submissionId: t.submissionId,
      channel: t.channel,
      mode: t.mode,
      environment: t.environment,
      attempt: t.attempt,
      ...(t.sentAt ? { sentAt: t.sentAt.toISOString() } : {}),
      ...(errorCode ? { errorCode } : {}),
    };
  }

  private async transition(
    tctx: TxRequestContext,
    t: TransmissionRow,
    next: TransmissionRow,
    ack: AcknowledgementRow,
  ): Promise<TransmissionRow> {
    await this.store.updateTransmission(tctx, next);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m6Ref('transmission', t.id),
      before: { status: t.status },
      after: {
        status: next.status,
        ...(next.coreId ? { coreId: next.coreId } : {}),
        ...(next.hcOfficialReceiptAt
          ? { hcOfficialReceiptAt: next.hcOfficialReceiptAt.toISOString() }
          : {}),
      },
      metadata: { ackId: ack.id, ackType: ack.type },
    });
    return next;
  }

  /** Applique un accusé rapproché à sa transmission (§3.3). */
  private async apply(
    tctx: TxRequestContext,
    ack: AcknowledgementRow,
    a: AnalyzedAck,
    t: TransmissionRow,
  ): Promise<TransmissionRow | undefined> {
    switch (a.type) {
      case 'as2_mdn': {
        if (t.status !== 'sent_awaiting_mdn') return t;
        const processed = a.parsed.processed === true;
        if (!processed) {
          // Le partenaire a reçu le message : aucune reprise automatique (REQ-M6-011).
          const next: TransmissionRow = {
            ...t,
            status: 'failed_transport',
            lastErrorCode: 'MDN_ERROR',
          };
          delete next.nextRetryAt;
          await this.transition(tctx, t, next, ack);
          await publish(
            this.p,
            tctx,
            submissionTransmissionFailed,
            this.payload(next, 'MDN_ERROR'),
          );
          return next;
        }
        if (a.parsed.signatureValid !== true || a.parsed.micMatches === false) {
          const code =
            a.parsed.signatureValid !== true ? 'MDN_SIGNATURE_INVALID' : 'MDN_MIC_MISMATCH';
          return this.transition(tctx, t, { ...t, lastErrorCode: code }, ack);
        }
        return this.transition(tctx, t, { ...t, status: 'mdn_received' }, ack);
      }
      case 'fda_ack': {
        const coreId = a.coreId ?? t.coreId;
        if (t.status === 'mdn_received') {
          return this.transition(
            tctx,
            t,
            { ...t, status: 'gateway_ack', ...(coreId ? { coreId } : {}) },
            ack,
          );
        }
        return coreId && !t.coreId ? this.transition(tctx, t, { ...t, coreId }, ack) : t;
      }
      case 'hc_ack_receipt':
        if (!['gateway_ack', 'mdn_received', 'manual_recorded'].includes(t.status)) return t;
        return this.receipt(
          tctx,
          t,
          ack,
          ack.officialTimestamp ?? ack.receivedAt,
          'hc_receipt_received',
        );
      case 'hc_validation_report':
        return this.validationFailed(tctx, t, ack);
      case 'e2b_ack': {
        if (!['mdn_received', 'sent_awaiting_mdn', 'manual_recorded'].includes(t.status)) return t;
        const request = await this.store.getRequestForSubmission(t.submissionId);
        const at = ack.officialTimestamp ?? ack.receivedAt;
        if (request?.icsrMessageId && ack.ackCode) {
          await publish(this.p, tctx, submissionE2bAckReceived, {
            submissionId: t.submissionId,
            icsrMessageId: request.icsrMessageId,
            ackCode: ack.ackCode,
            ackFileId: ack.rawRef as UUID,
            ackId: ack.id,
            ...(ack.ackCode === 'AA' ? { hcOfficialReceiptAt: at.toISOString() } : {}),
          });
        }
        if (ack.ackCode === 'AA') return this.receipt(tctx, t, ack, at, 'accepted');
        const next = await this.transition(
          tctx,
          t,
          { ...t, status: 'rejected', lastErrorCode: `E2B_${ack.ackCode ?? 'UNKNOWN'}` },
          ack,
        );
        const s = await this.store.getSubmission(t.submissionId);
        if (s)
          await this.store.updateSubmission(tctx, {
            ...s,
            status: 'rejected',
            ackReceivedAt: ack.receivedAt,
          });
        return next;
      }
      default:
        return t;
    }
  }

  /** Réception officielle confirmée (INT-03). */
  private async receipt(
    tctx: TxRequestContext,
    t: TransmissionRow,
    ack: AcknowledgementRow,
    at: Date,
    status: 'hc_receipt_received' | 'accepted',
  ): Promise<TransmissionRow> {
    const deemed = deemedReceiptDate(at, this.p.holidays);
    const next = await this.transition(
      tctx,
      t,
      { ...t, status, hcOfficialReceiptAt: at, deemedReceiptDate: deemed },
      ack,
    );
    const s = await this.store.getSubmission(t.submissionId);
    if (s) {
      await this.store.updateSubmission(tctx, {
        ...s,
        status: 'acknowledged',
        ackReceivedAt: ack.receivedAt,
        hcOfficialReceiptAt: at,
        deemedReceiptDate: deemed,
      });
    }
    if (s) await this.deadlineHooks?.onReceipt(tctx, s, deemed);
    if (s && isSourceModule(s.sourceModule)) {
      await publish(this.p, tctx, submissionReceiptConfirmed, {
        submissionId: s.id,
        transmissionId: t.id,
        sourceModule: s.sourceModule,
        sourceRef: s.sourceRef,
        ...(s.deadlineId ? { deadlineId: s.deadlineId } : {}),
        hcOfficialReceiptAt: at.toISOString(),
        deemedReceiptDate: deemed,
        channel: t.channel,
      });
    }
    return next;
  }

  /** Rapport d'échec de validation de Santé Canada (REQ-M6-014) : correction par nouvelle version. */
  private async validationFailed(
    tctx: TxRequestContext,
    t: TransmissionRow,
    ack: AcknowledgementRow,
  ): Promise<TransmissionRow> {
    if (t.status !== 'hc_receipt_received') return t;
    const next = await this.transition(tctx, t, { ...t, status: 'hc_validation_failed' }, ack);
    const s = await this.store.getSubmission(t.submissionId);
    if (s) await this.store.updateSubmission(tctx, { ...s, status: 'rejected' });
    const pkg = t.packageId ? await this.store.getPackage(t.packageId) : undefined;
    if (pkg) {
      if (pkg.status === 'signed')
        await this.store.updatePackage(tctx, { ...pkg, status: 'superseded' });
      const versions = await this.store.listPackages(pkg.submissionId);
      const draft: PackageRow = {
        id: newId(this.p.clock),
        submissionId: pkg.submissionId,
        packageVersion: Math.max(...versions.map((v) => v.packageVersion)) + 1,
        ...(pkg.dossierId ? { dossierId: pkg.dossierId } : {}),
        ...(pkg.format ? { format: pkg.format } : {}),
        ...(pkg.sequence ? { sequence: pkg.sequence } : {}),
        ...(pkg.topLevelFolder ? { topLevelFolder: pkg.topLevelFolder } : {}),
        // XML REP repris (une nouvelle importation reste possible, lot M6-06).
        ...(pkg.repRtFileRef ? { repRtFileRef: pkg.repRtFileRef } : {}),
        ...(pkg.repPiFileRef ? { repPiFileRef: pkg.repPiFileRef } : {}),
        ...(pkg.repTemplateVersion ? { repTemplateVersion: pkg.repTemplateVersion } : {}),
        totalBytes: 0,
        fileCount: 0,
        status: 'draft',
        createdById: tctx.actor.id,
        createdAt: this.p.clock.now(),
      };
      await this.store.insertPackage(tctx, draft);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('submission_package', draft.id),
        after: { packageVersion: draft.packageVersion, status: 'draft', correctionOf: pkg.id },
      });
    }
    await publish(this.p, tctx, submissionHcValidationRejected, {
      submissionId: t.submissionId,
      transmissionId: t.id,
      reportAckId: ack.id,
    });
    return next;
  }
}
