/**
 * Abonnements de M1 aux événements de M6 (registre 04 §3, `M1_SUBSCRIPTIONS`) :
 * `m1.transmission_sent`, `m1.transmission_failed_task`, `m1.e2b_ack_reconciliation`. Les
 * gestionnaires s'exécutent dans le contexte système et sont idempotents.
 *
 * @packageDocumentation
 */
import type { EventBus, RequestContext, UUID } from '@biovigil/contracts';
import {
  submissionE2bAckReceived,
  submissionReceiptConfirmed,
  submissionTransmissionFailed,
  submissionTransmissionSent,
} from '@biovigil/contracts/m6';
import type { IcsrSubmissionService } from './submission.service.js';

/** Événements de M6 consommés par l'orchestration de soumission. */
export const M1_SUBMISSION_EVENTS = [
  submissionTransmissionSent.name,
  submissionTransmissionFailed.name,
  submissionE2bAckReceived.name,
  submissionReceiptConfirmed.name,
] as const;

/**
 * Applique un événement de M6 (bus en processus, ou relais HTTP interne depuis le travailleur).
 * Renvoie `false` si l'événement n'est pas consommé par M1.
 */
export async function handleM6Event(
  service: IcsrSubmissionService,
  ctx: RequestContext,
  name: string,
  payload: unknown,
): Promise<boolean> {
  if (name === submissionTransmissionSent.name) {
    const p = submissionTransmissionSent.payload.parse(payload);
    await service.onTransmissionSent(ctx, {
      submissionId: p.submissionId as UUID,
      ...(p.sentAt ? { sentAt: p.sentAt } : {}),
    });
    return true;
  }
  if (name === submissionTransmissionFailed.name) {
    const p = submissionTransmissionFailed.payload.parse(payload);
    await service.onTransmissionFailed(ctx, {
      submissionId: p.submissionId as UUID,
      ...(p.errorCode ? { errorCode: p.errorCode } : {}),
    });
    return true;
  }
  if (name === submissionE2bAckReceived.name) {
    const p = submissionE2bAckReceived.payload.parse(payload);
    await service.onE2bAck(ctx, {
      submissionId: p.submissionId as UUID,
      icsrMessageId: p.icsrMessageId as UUID,
      ackCode: p.ackCode,
      ackFileId: p.ackFileId as UUID,
      ...(p.ackId ? { ackId: p.ackId as UUID } : {}),
      ...(p.hcOfficialReceiptAt ? { hcOfficialReceiptAt: p.hcOfficialReceiptAt } : {}),
    });
    return true;
  }
  if (name === submissionReceiptConfirmed.name) {
    const p = submissionReceiptConfirmed.payload.parse(payload);
    if (p.sourceModule !== 'm1') return true;
    await service.onReceiptConfirmed(ctx, {
      submissionId: p.submissionId as UUID,
      ...(p.deadlineId ? { deadlineId: p.deadlineId as UUID } : {}),
      hcOfficialReceiptAt: p.hcOfficialReceiptAt,
    });
    return true;
  }
  return false;
}

/** Inscrit les abonnements sur un bus qui répartit en processus (banc d'essai, travailleur). */
export function registerM1SubmissionSubscriptions(
  bus: EventBus,
  service: IcsrSubmissionService,
  systemContext: () => RequestContext,
): void {
  bus.subscribe('m1.transmission_sent', submissionTransmissionSent, async (evt) => {
    await handleM6Event(service, systemContext(), evt.name, evt.payload);
  });
  bus.subscribe('m1.transmission_failed_task', submissionTransmissionFailed, async (evt) => {
    await handleM6Event(service, systemContext(), evt.name, evt.payload);
  });
  bus.subscribe('m1.e2b_ack_reconciliation', submissionE2bAckReceived, async (evt) => {
    await handleM6Event(service, systemContext(), evt.name, evt.payload);
  });
  bus.subscribe('m1.receipt_confirmed', submissionReceiptConfirmed, async (evt) => {
    await handleM6Event(service, systemContext(), evt.name, evt.payload);
  });
}
