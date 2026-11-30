/**
 * Consignation d'un envoi en mode paquet (lot M6-15 ; §3.3 `manual_pending` → `manual_recorded`
 * → `hc_receipt_received`) : l'utilisateur téléverse le paquet dans l'USP de la FDA (ou un
 * portail), puis dépose ses preuves (capture, confirmation) et les fichiers d'accusés
 * téléchargés ; M6 les vérifie (SHA-256), les conserve, publie `submission.transmission.sent`
 * (`sentAt` prouvé) et analyse les accusés (accusé FDA, *ACK Receipt* HC → réception officielle
 * et `submission.receipt.confirmed`, INT-03).
 *
 * @packageDocumentation
 */
import type { M6DeadlineHooks } from '../../deadlines/deadlines.service.js';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m6ManualRecordBodySchema, submissionTransmissionSent } from '@biovigil/contracts/m6';
import { PORTAL_PROOF_KINDS_WITH_NUMBER, validateConfirmationNumber } from '@biovigil/gateway';
import type { AckService, IngestedAck } from '../../acknowledgements/ack.service.js';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  readAll,
  sha256Hex,
  write,
  type M6Platform,
} from '../../common/platform.js';
import type { TransmissionRow } from '../../store/model.js';
import type { M6Store } from '../../store/store.js';

/** Consignation des envois manuels. */
export class ManualTransmissionService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly acks: AckService,
  ) {}

  private deadlineHooks?: M6DeadlineHooks;

  /** Crochets d'échéance (M6-22). */
  setDeadlineHooks(h: M6DeadlineHooks): void {
    this.deadlineHooks = h;
  }

  private async verifyFile(ctx: RequestContext, file: { fileId: string; sha256: string }) {
    const stored = await this.p.storage.get(ctx, file.fileId as UUID);
    const bytes = await readAll(stored.stream);
    if (sha256Hex(bytes) !== file.sha256) {
      m6Fail('PACKAGE_HASH_MISMATCH', { fileId: file.fileId }, 'm6.errors.hash_mismatch');
    }
    return { bytes, mime: stored.mime };
  }

  /** `POST /transmissions/{id}/manual-record`. */
  async record(
    ctx: RequestContext,
    transmissionId: UUID,
    raw: unknown,
  ): Promise<{ transmission: TransmissionRow; acknowledgements: IngestedAck[] }> {
    const body = parseM6Input(m6ManualRecordBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.transmission.send');
    const t = await this.store.getTransmission(transmissionId);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId });
    if (t.status !== 'manual_pending') {
      m6Fail('TRANSMISSION_INVALID_STATE', { transmissionId, status: t.status });
    }
    for (const proof of body.proofs) await this.verifyFile(ctx, proof.file);
    // Télécopieur : le rapport de transmission (fournisseur ou saisie manuelle consignée) est obligatoire.
    if (t.channel === 'fax' && !body.proofs.some((x) => x.kind === 'fax_report')) {
      m6Fail('FAX_REPORT_REQUIRED', { transmissionId }, 'm6.errors.fax_report_required');
    }
    // Portail assisté : le numéro de confirmation délivré par le portail est obligatoire.
    if (t.channel === 'portal') {
      const needs = body.proofs.filter((x) => PORTAL_PROOF_KINDS_WITH_NUMBER.includes(x.kind));
      const hasNumber = needs.some((x) => validateConfirmationNumber(x.confirmationNumber).ok);
      if (!hasNumber || needs.length === 0) {
        m6Fail(
          'CONFIRMATION_NUMBER_REQUIRED',
          { transmissionId },
          'm6.errors.confirmation_number_required',
        );
      }
    }
    const sentAt = new Date(body.sentAt);
    if (sentAt.getTime() > this.p.clock.now().getTime()) {
      m6Fail('TRANSMISSION_INVALID_STATE', { transmissionId, cause: 'sent_at_in_future' });
    }
    const recorded = await write(this.p, ctx, null, undefined, async (tctx) => {
      const row: TransmissionRow = { ...t, status: 'manual_recorded', sentAt };
      await this.store.updateTransmission(tctx, row);
      for (const proof of body.proofs) {
        const id = newId(this.p.clock);
        await this.store.insertProof(tctx, {
          id,
          transmissionId: t.id,
          kind: proof.kind,
          fileRef: proof.file.fileId,
          sha256: proof.file.sha256,
          ...(proof.confirmationNumber ? { confirmationNumber: proof.confirmationNumber } : {}),
          capturedAt: this.p.clock.now(),
          capturedById: ctx.actor.id,
        });
        await audit(this.p, tctx, {
          action: 'create',
          entity: m6Ref('delivery_proof', id),
          after: { kind: proof.kind, sha256: proof.file.sha256, transmissionId: t.id },
        });
      }
      const submission = await this.store.getSubmission(t.submissionId);
      if (submission)
        await this.store.updateSubmission(tctx, { ...submission, status: 'sent', sentAt });
      if (body.proofs[0])
        await this.deadlineHooks?.onProofRecorded(tctx, t.id, body.proofs[0].file.fileId);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status },
        after: {
          status: 'manual_recorded',
          sentAt: sentAt.toISOString(),
          proofs: body.proofs.length,
        },
      });
      await publish(this.p, tctx, submissionTransmissionSent, {
        transmissionId: t.id,
        submissionId: t.submissionId,
        channel: t.channel,
        mode: t.mode,
        environment: t.environment,
        attempt: t.attempt,
        sentAt: sentAt.toISOString(),
      });
      return row;
    });
    const acknowledgements: IngestedAck[] = [];
    for (const file of body.ackFiles) {
      const { bytes, mime } = await this.verifyFile(ctx, file);
      let ingested = await this.acks.ingestPayload(ctx, { payload: bytes, contentType: mime });
      // Accusé fourni pour cette transmission : rapprochement manuel s'il n'a pas été trouvé.
      if (!ingested.ack.transmissionId) {
        ingested = await this.acks.match(ctx, ingested.ack.id, {
          transmissionId: t.id,
          reason: 'Accusé déposé avec la consignation de l’envoi',
        });
      }
      acknowledgements.push(ingested);
    }
    const final = (await this.store.getTransmission(t.id)) ?? recorded;
    return { transmission: final, acknowledgements };
  }
}
