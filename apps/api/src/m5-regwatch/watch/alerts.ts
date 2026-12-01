/**
 * Création des alertes de M5 (`M5Alert`) : une seule alerte par `dedupKey` (§3.3, P4), audit,
 * événement `regwatch.alert.raised`. Utilisé par les autorisations (`standard_exceeded`), les
 * jalons (`milestone_slip`), la VAN (`npv_delta`), les connecteurs et la correspondance (M5-26).
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { regwatchAlertRaised, type M5AlertType, type M5Severity } from '@biovigil/contracts/m5';
import { torontoDay } from '../common/dates.js';
import { audit, m5Ref, newId, publish, type M5Platform } from '../common/platform.js';
import type { AlertRow, M5Store } from '../store/store.js';

/** Entrée d'une alerte. */
export interface RaiseAlertInput {
  type: M5AlertType;
  severity: M5Severity;
  dedupKey: string;
  title: string;
  summary: string;
  entityType: string;
  entityId: string;
  productId?: string;
  dealId?: string;
  runId?: string;
  watchlistEntryId?: string;
}

/** Crée l'alerte si sa clé n'existe pas ; renvoie l'alerte et `created`. */
export async function raiseAlert(
  p: M5Platform,
  store: M5Store,
  tctx: TxRequestContext,
  input: RaiseAlertInput,
): Promise<{ alert: AlertRow; created: boolean }> {
  const existing = (await store.alerts.list({ dedupKey: input.dedupKey }))[0];
  if (existing) return { alert: existing, created: false };
  const alert: AlertRow = {
    id: newId(p.clock),
    type: input.type,
    severity: input.severity,
    status: 'new',
    dedupKey: input.dedupKey,
    title: input.title,
    summary: input.summary,
    entityType: input.entityType,
    entityId: input.entityId,
    watchlistEntryId: input.watchlistEntryId ?? null,
    productId: input.productId ?? null,
    dealId: input.dealId ?? null,
    runId: input.runId ?? null,
    triagedById: null,
    triagedAt: null,
    decisionReason: null,
    taskId: null,
    createdAt: p.clock.now(),
  };
  await store.alerts.save(tctx, alert);
  await audit(p, tctx, {
    action: 'create',
    entity: m5Ref('alert', alert.id),
    after: { type: alert.type, severity: alert.severity, dedupKey: alert.dedupKey },
  });
  // Échéance de tri (`M5_ALERT_TRIAGE`, valeur prudente : délai `critical`, §6).
  await p.deadlines.schedule(tctx, {
    rule: 'M5_ALERT_TRIAGE',
    entity: m5Ref('alert', alert.id),
    day0: torontoDay(alert.createdAt),
    day0Evidence: { note: `Création de l'alerte (${alert.severity})` },
  });
  await publish(p, tctx, regwatchAlertRaised, {
    alertId: alert.id as UUID,
    type: alert.type,
    severity: alert.severity,
    entityRef: { entityType: input.entityType, entityId: input.entityId },
  });
  return { alert, created: true };
}
