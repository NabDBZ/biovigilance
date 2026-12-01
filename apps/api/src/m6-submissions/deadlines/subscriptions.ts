/**
 * Abonnements de M6 (§8 « Consommés » ; consommateurs déclarés au manifeste, 04 §3.3) :
 * `core.deadline.escalated` et `core.deadline.reminder_sent` réévaluent `M6_CUTOFF_RISK` pour la
 * soumission dont `deadlineId` est l'échéance amont. Idempotence : `ProcessedEvent` du bus.
 *
 * @packageDocumentation
 */
import { coreDeadlineEscalated, coreDeadlineReminderSent } from '@biovigil/contracts';
import type { UUID } from '@biovigil/contracts';
import type { M6Platform } from '../common/platform.js';
import type { M6DeadlineService } from './deadlines.service.js';

/** Branche les abonnements de M6 sur le bus. */
export function registerM6Subscriptions(p: M6Platform, deadlines: M6DeadlineService): void {
  p.events.subscribe('m6.cutoff_risk_on_escalation', coreDeadlineEscalated, async (evt, ctx) => {
    await deadlines.reevaluateCutoff(
      ctx,
      evt.payload.deadlineId as UUID,
      `escalated:${evt.payload.level}`,
    );
  });
  p.events.subscribe('m6.cutoff_risk_on_reminder', coreDeadlineReminderSent, async (evt, ctx) => {
    await deadlines.reevaluateCutoff(
      ctx,
      evt.payload.deadlineId as UUID,
      `reminder:${evt.payload.offsetLabel}`,
    );
  });
}
