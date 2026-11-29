/**
 * Manifeste de M5 (M0 §7.1.2) : permissions, règles d'échéance, événements
 * publiés (`homologation.*`, `regwatch.*`), abonnements (colonnes 3 et 4 du registre 04 §3.3),
 * types de tâches et indicateurs de configuration (INT-15).
 *
 * Les règles `M5_HC_CLOCK_<code de norme>` (gabarit) ne figurent pas au manifeste : elles sont
 * construites par `m5HcClockRule` à l'activation d'une version de norme de service.
 *
 * @packageDocumentation
 */
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EventSubscriptionDef,
} from '../manifest.js';
import type { TaskTypeDef } from '../tasks.js';
import { M5_EVENTS } from '../events/m5/index.js';
import { M5_DEADLINE_RULES } from '../deadlines/m5.js';
import { M5_FEATURE_FLAGS, M5_PERMISSIONS } from './permissions.js';

/** Plage de version des contrats attendue par M5. */
export const M5_CONTRACTS_VERSION = '^0.3.0';

/**
 * Champs PII de M5 (§5.2) : contacts des concédants, chiffrés et masqués. Les types d'entités ne
 * sont pas déclarés au manifeste contractuel (comme M4 et M6) : **aucune classe de conservation
 * M5 n'est inscrite au registre 04 §2** et `EntityTypeDef.retentionClass` est obligatoire ; ils
 * seront ajoutés avec la classe que M0 inscrira (question ouverte de M5-02).
 */
export const M5_PII_PATHS = {
  m5_licensor_deal: ['$.contacts[*].fullName', '$.contacts[*].email', '$.contacts[*].phone'],
} as const;

/**
 * Abonnements de M5. Les 6 premiers figurent au §8 de la spec (colonne 3) ; les 22 suivants sont
 * annoncés par l'émetteur (colonne 4) et ajoutés par M5-02.
 */
export const M5_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  { consumer: 'm5.authorization_submitted', event: 'submission.transmission.sent' },
  { consumer: 'm5.authorization_acknowledged', event: 'submission.receipt.confirmed' },
  { consumer: 'm5.signature_applied', event: 'core.signature.applied' },
  { consumer: 'm5.deadline_missed_alert', event: 'core.deadline.missed' },
  { consumer: 'm5.shortage_posted_status', event: 'supply.shortage.posted' },
  { consumer: 'm5.recall_decided_status', event: 'supply.recall.decided' },
  // Annoncés par l'émetteur (colonne 4), ajoutés par M5-02
  { consumer: 'm5.import_item_confirmed', event: 'core.import.item_confirmed' },
  { consumer: 'm5.regulatory_role_changed', event: 'core.person.regulatory_role_changed' },
  { consumer: 'm5.din_status_changed', event: 'core.presentation.din_status_changed' },
  { consumer: 'm5.referential_updated', event: 'core.referential.updated' },
  { consumer: 'm5.hc_request_received', event: 'safety.hc_request.received' },
  { consumer: 'm5.risk_communication_label', event: 'safety.risk_communication.disseminated' },
  { consumer: 'm5.rmp_accepted', event: 'safety.rmp.accepted' },
  { consumer: 'm5.rmp_submitted', event: 'safety.rmp.submitted' },
  { consumer: 'm5.signal_decided_label', event: 'safety.signal.decided' },
  { consumer: 'm5.signal_not_validated', event: 'safety.signal.not_validated' },
  { consumer: 'm5.signal_validated', event: 'safety.signal.validated' },
  { consumer: 'm5.significant_change_concluded', event: 'safety.significant_change.concluded' },
  { consumer: 'm5.discontinuation_decided', event: 'supply.discontinuation.decided' },
  {
    consumer: 'm5.discontinuation_minister_notified',
    event: 'supply.discontinuation.minister_notified',
  },
  { consumer: 'm5.discontinuation_posted', event: 'supply.discontinuation.posted' },
  { consumer: 'm5.recall_closed', event: 'supply.recall.closed' },
  { consumer: 'm5.recall_ended', event: 'supply.recall.ended' },
  { consumer: 'm5.recall_launched', event: 'supply.recall.launched' },
  { consumer: 'm5.shortage_confirmed', event: 'supply.shortage.confirmed' },
  { consumer: 'm5.shortage_dismissed', event: 'supply.shortage.dismissed' },
  { consumer: 'm5.shortage_resolved', event: 'supply.shortage.resolved' },
  { consumer: 'm5.shortage_updated', event: 'supply.shortage.updated' },
];

function task(code: string, defaultRole: string): TaskTypeDef {
  return {
    code: `m5.${code}`,
    module: 'm5',
    titleKey: `m5.tasks.${code}`,
    defaultRole,
    requiresOutcome: true,
  };
}

/** Types de tâches créés par M5. */
export const M5_TASK_TYPES: readonly TaskTypeDef[] = [
  task('rsd_renewal', 'qp_rsd'),
  task('del_annual_review', 'regulatory_affairs'),
  task('refusal_analysis', 'regulatory_affairs'),
  task('regchange_assess', 'regulatory_affairs'),
  task('alert_follow_up', 'regulatory_affairs'),
];

/** Manifeste de M5. */
export const M5_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm5',
  contractsVersion: M5_CONTRACTS_VERSION,
  permissions: [...M5_PERMISSIONS],
  entityTypes: [],
  deadlineRules: [...M5_DEADLINE_RULES],
  events: [...M5_EVENTS],
  subscriptions: [...M5_SUBSCRIPTIONS],
  taskTypes: [...M5_TASK_TYPES],
  featureFlags: [...M5_FEATURE_FLAGS],
  navigation: [
    {
      key: 'm5.dashboard',
      labelKey: 'm5.nav.dashboard',
      href: '/m5',
      requiredPermission: 'm5.dashboard.read',
      order: 10,
    },
    {
      key: 'm5.authorizations',
      labelKey: 'm5.nav.authorizations',
      href: '/m5/authorizations',
      requiredPermission: 'm5.authorization.read',
      order: 20,
    },
    {
      key: 'm5.watch',
      labelKey: 'm5.nav.watch',
      href: '/m5/watch',
      requiredPermission: 'm5.watch.read',
      order: 30,
    },
  ],
});
