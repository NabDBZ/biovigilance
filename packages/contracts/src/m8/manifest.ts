/**
 * Manifeste de M8 (statistiques) : permissions, règle `M8_EXEC_MONTHLY_REPORT`, événements
 * `stats.*`, abonnements aux 58 événements du §8 (projections en lecture seule), navigation de
 * la coquille et indicateurs de configuration.
 *
 * @packageDocumentation
 */
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EventSubscriptionDef,
} from '../manifest.js';
import { M8_DEADLINE_RULES } from '../deadlines/m8.js';
import { M8_EVENTS } from '../events/m8.js';
import { M8_FEATURE_FLAGS, M8_PERMISSIONS } from './permissions.js';

/** Plage de version des contrats attendue par M8. */
export const M8_CONTRACTS_VERSION = '^0.3.0';

/** Événements consommés par les projections de M8 (§8 ; registre 04 §3.3, colonne 3). */
export const M8_CONSUMED_EVENTS = [
  'core.deadline.scheduled',
  'core.deadline.met',
  'core.deadline.missed',
  'core.deadline.waived',
  'core.deadline.superseded',
  'core.signature.applied',
  'core.document_version.status_changed',
  'core.presentation.din_status_changed',
  'icsr.case.created',
  'icsr.case.triaged',
  'icsr.case.submitted',
  'icsr.case.special_situation_flagged',
  'icsr.case.nullified',
  'icsr.message.acknowledged',
  'icsr.message.rejected',
  'safety.signal.detected',
  'safety.signal.validated',
  'safety.signal.closed',
  'safety.signal.reopened',
  'safety.foreign_action.detected',
  'safety.foreign_action.notified',
  'safety.risk_communication.disseminated',
  'safety.rmp_commitment.completed',
  'safety.rmp_commitment.overdue',
  'safety.report.finalized',
  'literature.strategy.approved',
  'literature.run.completed',
  'literature.run.failed',
  'literature.article.screened',
  'literature.case.handed_off',
  'supply.complaint.received',
  'supply.complaint.closed',
  'supply.recall.decided',
  'supply.recall.closed',
  'supply.shortage.confirmed',
  'supply.shortage.resolved',
  'supply.discontinuation.decided',
  'supply.rsd_incident.detected',
  'supply.rsd_incident.closed',
  'supply.rsd_monthly_report.submitted',
  'supply.import.batch_accepted',
  'homologation.authorization.status_changed',
  'homologation.milestone.completed',
  'homologation.milestone.slipped',
  'homologation.standard_clock.exceeded',
  'homologation.report.approved',
  'submission.transmission.sent',
  'submission.receipt.confirmed',
  'submission.ack.received',
  'submission.hc.validation_rejected',
  'quality.sop.effective',
  'quality.deviation.opened',
  'quality.capa.closed',
  'training.assignment.created',
  'training.assignment.completed',
  'training.assignment.overdue',
  'validation.tests.ingested',
  'validation.traceability.generated',
] as const;

/** Consommateur `m8.<usage>` d'un événement. */
export function m8ConsumerName(event: string): string {
  return `m8.projection_${event.replace(/\./g, '_')}`;
}

/** Abonnements de M8 (lecture seule). */
export const M8_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = M8_CONSUMED_EVENTS.map(
  (event) => ({ consumer: m8ConsumerName(event), event }),
);

/** Manifeste du module M8. */
export const M8_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm8',
  contractsVersion: M8_CONTRACTS_VERSION,
  permissions: [...M8_PERMISSIONS],
  // Aucune entité réglementée exposée à la recherche ; les instantanés et rapports sont des
  // documents M0 (classe de conservation du type de document).
  entityTypes: [],
  deadlineRules: [...M8_DEADLINE_RULES],
  events: [...M8_EVENTS],
  subscriptions: [...M8_SUBSCRIPTIONS],
  navigation: [
    {
      key: 'm8.stats',
      labelKey: 'm8.nav.stats',
      href: '/stats/products',
      requiredPermission: 'm8.dashboard.read',
      icon: 'chart',
      order: 80,
    },
  ],
  dashboardWidgets: [
    {
      key: 'm8.compliance_summary',
      titleKey: 'm8.widgets.compliance_summary',
      componentKey: 'm8-compliance-summary',
      requiredPermission: 'm8.dashboard.read',
      order: 80,
    },
  ],
  featureFlags: [...M8_FEATURE_FLAGS],
});
