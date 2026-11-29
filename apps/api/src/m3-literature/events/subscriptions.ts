/**
 * Abonnements de M3 (manifeste `M3_SUBSCRIPTIONS`, spec §8) : chaque consommateur est nommé et
 * idempotent (`ProcessedEvent`). Réactions :
 * - `icsr.case.created` / `icsr.case.nullified` : lien et annotation des issues (M3-10) ;
 * - `safety.report.data_locked` : contrôle de couverture et synthèse de période (M3-14) ;
 * - `safety.signal.validated` : revue de la stratégie à 30 j (M3-03) ;
 * - `core.deadline.missed` : aucune action propre (bandeau et tâche de justification par M0 ;
 *   les tableaux de bord de M3 lisent l'état des échéances) ;
 * - autres abonnements déclarés : sans effet tant que la réaction n'est pas spécifiée.
 *
 * @packageDocumentation
 */
import {
  coreDeadlineMissed,
  icsrCaseCreated,
  icsrCaseNullified,
  safetyReportDataLocked,
  safetySignalValidated,
  type EventBus,
  type UUID,
} from '@biovigil/contracts';
import type { M3Platform } from '../common/platform.js';
import type { M3Services } from '../services.js';

/** Enregistre les abonnements de M3 sur le bus. */
export function registerM3Subscriptions(bus: EventBus, s: M3Services, p: M3Platform): void {
  bus.subscribe('m3.outcome_case_link', icsrCaseCreated, (evt, tctx) =>
    s.handoff.onCaseCreated(tctx, evt.payload),
  );
  bus.subscribe('m3.outcome_case_nullified', icsrCaseNullified, (evt, tctx) =>
    s.handoff.onCaseNullified(tctx, evt.payload),
  );
  bus.subscribe('m3.strategy_review_on_signal', safetySignalValidated, async (evt, tctx) => {
    const substanceId = await p.signals?.substanceOf(evt.payload.signalId as UUID);
    if (substanceId)
      await s.strategies.scheduleReviewAfterSignal(tctx, substanceId, evt.payload.signalId as UUID);
  });
  bus.subscribe('m3.period_summary_on_lock', safetyReportDataLocked, async (evt, tctx) => {
    await s.periodSummary.onDataLocked(tctx, evt.payload);
  });
  bus.subscribe('m3.deadline_missed_justification', coreDeadlineMissed, async () => undefined);
}
