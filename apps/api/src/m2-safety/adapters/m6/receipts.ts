/**
 * Accusés de M6 consommés par M2 (lot M2-10 ; §8, INT-03) :
 *
 * - `submission.transmission.sent` → rapport `submitted`, demande `submitted` ;
 * - `submission.receipt.confirmed` → rapport `acknowledged`, avis `acknowledged`, demande
 *   `closed` ; M2 **marque lui-même** ses échéances `met` (`metAt` = réception officielle par
 *   Santé Canada) ;
 * - `submission.hc.validation_rejected` → échéances **maintenues ouvertes**, tâche d'alerte au
 *   pv_head, audit.
 *
 * Rapprochement par `submissionId` (rapports, avis, mesures étrangères, demandes). Le bus garantit
 * l'idempotence par consommateur ; les mises à jour sont aussi idempotentes (état cible déjà
 * atteint : rien).
 *
 * @packageDocumentation
 */
import {
  submissionHcValidationRejected,
  submissionReceiptConfirmed,
  submissionTransmissionSent,
  type EntityRef,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { audit, m2Ref, nowIso, type M2Platform } from '../../common/platform.js';
import type { M2Store } from '../../store/store.js';

/** Échéances M2 satisfaites par l'accusé de Santé Canada. */
const RECEIPT_RULES = new Set([
  'M2_HC_ASR_REQUEST_DUE',
  'M2_HC_IRSR_DUE',
  'M2_HC_CASE_FORMS_DUE',
  'M2_HC_VANESSA_ORDER_DUE',
  'M2_HC_RMP_CLARIFICATION',
  'M2_HC_SIG_CHANGE_NOTIFY',
  'M2_HC_FOREIGN_ACTION_72H',
  'M2_HC_FOREIGN_FOLLOWUP',
  'M2_HC_FOREIGN_EMAIL_FALLBACK_ESG',
  'M2_HC_CSO_PROPOSED_TC_90D',
  'M2_HC_CSO_TRMP_ANNUAL',
  'M2_HC_CSO_RETRO_PASS_REPORT_30M',
  'M2_HC_CSO_PROSP_PASS_FINAL_48M',
  'M2_HC_CSO_MULTISURV_ANNUAL',
]);

/** Entités de M2 liées à une soumission. */
async function linked(store: M2Store, submissionId: string) {
  const [reports, notices, actions, requests] = await Promise.all([
    store.find('report', { submissionId }),
    store.find('notice', { submissionId }),
    store.find('foreignAction', { submissionId }),
    store.find('hcRequest', { submissionId }),
  ]);
  return { reports, notices, actions, requests };
}

async function markMet(
  p: M2Platform,
  tctx: TxRequestContext,
  entity: EntityRef,
  submissionId: string,
  metAt: string,
): Promise<number> {
  let n = 0;
  for (const d of await p.deadlines.listForEntity(entity)) {
    if (!RECEIPT_RULES.has(d.rule) || !['open', 'missed'].includes(d.status)) {
      continue;
    }
    await p.deadlines.markMet(tctx, d.id, {
      kind: 'submission_ack',
      ref: `submission:${submissionId}`,
      metAt,
    });
    n += 1;
  }
  return n;
}

/** Branche les abonnements aux accusés de M6. */
export function registerM6Receipts(p: M2Platform, store: M2Store): void {
  p.events.subscribe('m2.submission_sent', submissionTransmissionSent, async (evt, tctx) => {
    const { reports, requests } = await linked(store, evt.payload.submissionId);
    const now = nowIso(p.clock);
    for (const r of reports) {
      if (r.status !== 'submission_pending') continue;
      await store.update(tctx, 'report', { ...r, status: 'submitted', updatedAt: now });
      await audit(p, tctx, {
        action: 'status_change',
        entity: m2Ref('m2_periodic_report', r.id),
        before: { status: r.status },
        after: { status: 'submitted' },
        reason: 'submission_sent',
        metadata: { submissionId: evt.payload.submissionId },
      });
    }
    for (const q of requests) {
      if (q.status === 'submitted' || q.status === 'closed') continue;
      await store.update(tctx, 'hcRequest', { ...q, status: 'submitted', updatedAt: now });
    }
  });

  p.events.subscribe('m2.submission_receipt_met', submissionReceiptConfirmed, async (evt, tctx) => {
    const { submissionId, hcOfficialReceiptAt } = evt.payload;
    const { reports, notices, actions, requests } = await linked(store, submissionId);
    const now = nowIso(p.clock);
    for (const r of reports) {
      if (r.status !== 'acknowledged') {
        await store.update(tctx, 'report', { ...r, status: 'acknowledged', updatedAt: now });
        await audit(p, tctx, {
          action: 'status_change',
          entity: m2Ref('m2_periodic_report', r.id),
          before: { status: r.status },
          after: { status: 'acknowledged' },
          reason: 'hc_receipt_confirmed',
          metadata: { submissionId, hcOfficialReceiptAt },
        });
      }
      await markMet(p, tctx, m2Ref('m2_periodic_report', r.id), submissionId, hcOfficialReceiptAt);
    }
    for (const n of notices) {
      if (n.status !== 'acknowledged') {
        await store.update(tctx, 'notice', { ...n, status: 'acknowledged', updatedAt: now });
      }
      await markMet(
        p,
        tctx,
        m2Ref('m2_significant_change_notice', n.id),
        submissionId,
        hcOfficialReceiptAt,
      );
    }
    for (const a of actions) {
      await markMet(p, tctx, m2Ref('m2_foreign_action', a.id), submissionId, hcOfficialReceiptAt);
    }
    for (const q of requests) {
      if (q.status !== 'closed') {
        await store.update(tctx, 'hcRequest', {
          ...q,
          status: 'closed',
          closedAt: now,
          updatedAt: now,
        });
      }
      await markMet(p, tctx, m2Ref('m2_hc_request', q.id), submissionId, hcOfficialReceiptAt);
    }
  });

  p.events.subscribe(
    'm2.submission_rejected',
    submissionHcValidationRejected,
    async (evt, tctx) => {
      const { reports, notices, actions, requests } = await linked(store, evt.payload.submissionId);
      const entities: EntityRef[] = [
        ...reports.map((r) => m2Ref('m2_periodic_report', r.id)),
        ...notices.map((n) => m2Ref('m2_significant_change_notice', n.id)),
        ...actions.map((a) => m2Ref('m2_foreign_action', a.id)),
        ...requests.map((q) => m2Ref('m2_hc_request', q.id)),
      ];
      for (const entity of entities) {
        // Échéance maintenue ouverte ; alerte au pv_head.
        await audit(p, tctx, {
          action: 'update',
          entity,
          reason: 'hc_validation_rejected',
          metadata: {
            submissionId: evt.payload.submissionId,
            reportAckId: evt.payload.reportAckId,
          },
        });
        await p.tasks.create(tctx, {
          type: 'm2.deadline.late_justification',
          entity,
          assigneeRole: 'pv_head',
          priority: 'critical',
        });
      }
    },
  );
}

/** Référence de source M2 d'une soumission (idempotence M6). */
export function m2SourceRef(kind: string, id: string): string {
  return `m2:${kind}:${id}`;
}

export type { UUID };
