/**
 * Consommateurs d'événements de M2 (lot M2-13 ; §8 « Consommés ») vers des candidats signaux et
 * des tâches :
 *
 * - `literature.signal_candidate.raised` (M3) → signal `literature` ;
 * - `supply.complaint.adverse_event_detected` (M4) → signal `quality_complaint` (substance
 *   déduite des calendriers de M2 qui couvrent la présentation ; sinon trace d'audit seulement) ;
 * - `icsr.case.nullified` (M1) → trace : la prochaine compilation exclut le cas, les instantanés
 *   existants restent intacts ;
 * - `core.deadline.missed` (M0) sur une échéance de M2 → tâche « justification de retard ».
 *
 * **Idempotence** : le bus déduplique par `(consommateur, eventId)` ; en plus, un candidat déjà créé
 * pour la même source (`sourceRefs`) n'est pas recréé, même si l'événement est republié sous un
 * autre identifiant.
 *
 * @packageDocumentation
 */
import {
  coreDeadlineMissed,
  icsrCaseNullified,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { literatureSignalCandidateRaised } from '@biovigil/contracts/m3';
import { supplyComplaintAdverseEventDetected } from '@biovigil/contracts/m4';
import { audit, m2Ref, type M2Platform } from '../common/platform.js';
import type { SignalService } from '../signals/signal.service.js';
import type { M2Store } from '../store/store.js';

type SourceRef = { module: 'm1' | 'm3' | 'm4'; entityType: string; entityId: string };

/** Vrai si un signal porte déjà cette source. */
export async function hasSignalForSource(store: M2Store, ref: SourceRef): Promise<boolean> {
  const all = await store.find('signal', {}, { includeDeleted: true });
  return all.some((s) =>
    ((s.sourceRefs as SourceRef[] | null) ?? []).some(
      (r) =>
        r.module === ref.module && r.entityType === ref.entityType && r.entityId === ref.entityId,
    ),
  );
}

/** Branche les consommateurs de M2. */
export function registerM2Consumers(p: M2Platform, store: M2Store, signals: SignalService): void {
  p.events.subscribe(
    'm2.literature_signal_candidate',
    literatureSignalCandidateRaised,
    async (evt, tctx) => {
      const ref: SourceRef = {
        module: 'm3',
        entityType: 'm3_outcome',
        entityId: evt.payload.outcomeId,
      };
      if (await hasSignalForSource(store, ref)) return;
      await signals.createInTx(tctx, {
        substanceId: evt.payload.substanceId as UUID,
        presentationIds: [],
        title: evt.payload.citation.slice(0, 500),
        meddraPtCode: evt.payload.meddraPtCode ?? null,
        sourceType: 'literature',
        sourceRefs: [ref as never],
        emergingIssue: false,
      });
    },
  );

  p.events.subscribe(
    'm2.quality_complaint_signal',
    supplyComplaintAdverseEventDetected,
    async (evt, tctx) => {
      const ref: SourceRef = {
        module: 'm4',
        entityType: 'm4_complaint',
        entityId: evt.payload.complaintId,
      };
      if (await hasSignalForSource(store, ref)) return;
      const schedule = (await store.find('schedule', { active: true })).find((s) =>
        s.presentationIds.includes(evt.payload.productPresentationId),
      );
      // Présentation hors des calendriers de M2 : aucune substance connue, aucun candidat créé
      // (M4 garde la plainte ; un PSQ peut créer le signal à la main).
      if (!schedule) return;
      await signals.createInTx(tctx, {
        substanceId: schedule.substanceId as UUID,
        presentationIds: [evt.payload.productPresentationId as UUID],
        title: `Plainte qualité avec issue clinique ${evt.payload.number}`,
        meddraPtCode: null,
        sourceType: 'quality_complaint',
        sourceRefs: [ref as never],
        emergingIssue: false,
      });
    },
  );

  p.events.subscribe('m2.compilation_case_nullified', icsrCaseNullified, async (evt, tctx) => {
    // Les instantanés existants restent intacts ; la prochaine compilation lit `nullified`.
    const reports = await store.find('report', { status: 'compiled' });
    for (const r of reports) {
      await audit(p, tctx, {
        action: 'update',
        entity: m2Ref('m2_periodic_report', r.id),
        reason: 'm1_case_nullified',
        metadata: { eventId: evt.id },
      });
    }
  });

  p.events.subscribe('m2.deadline_missed_justification', coreDeadlineMissed, async (evt, tctx) => {
    if (!evt.payload.rule.startsWith('M2_')) return;
    await lateTask(p, tctx, evt.payload.entity, evt.payload.deadlineId as UUID);
  });
}

async function lateTask(
  p: M2Platform,
  tctx: TxRequestContext,
  entity: { module: string; type: string; id: string },
  deadlineId: UUID,
) {
  await p.tasks.create(tctx, {
    type: 'm2.deadline.late_justification',
    entity: entity as never,
    assigneeRole: 'pv_head',
    priority: 'critical',
    titleParams: { deadlineId },
  });
}
