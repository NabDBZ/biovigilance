/**
 * Partie contractuelle du manifeste de M6 : permissions, règles d'échéance, événements publiés,
 * abonnements et types de tâches. Le manifeste complet (types d'entités, widgets, navigation,
 * politiques ABAC) est assemblé par l'application M6 (`apps/api/src/m6-submissions`) à partir de
 * cette base.
 *
 * @packageDocumentation
 */
import { defineManifest, type BiovigilModuleManifest } from '../manifest.js';
import type { TaskTypeDef } from '../tasks.js';
import { M6_DEADLINE_RULES } from '../deadlines/m6.js';
import { SUBMISSION_EVENTS } from '../events/submission.js';
import { M6_FEATURE_FLAGS } from './flags.js';
import { M6_PERMISSIONS } from './permissions.js';
import { M6_SUBSCRIPTIONS } from './subscriptions.js';

function task(code: string, defaultRole: string, requiresOutcome = true): TaskTypeDef {
  return {
    code: `m6.${code}`,
    module: 'm6',
    titleKey: `m6.tasks.${code}`,
    defaultRole,
    requiresOutcome,
  };
}

/** Types de tâches créés par M6 (règles §6, processus §3). */
export const M6_TASK_TYPES: readonly TaskTypeDef[] = [
  task('dossier_id.request', 'regulatory_affairs'),
  task('cesg.contact_hc', 'regulatory_affairs'),
  task('fda.contact_esg_helpdesk', 'regulatory_affairs'),
  task('portal.record_proof', 'regulatory_affairs'),
  task('manual.upload_package', 'regulatory_affairs'),
  task('fallback.switch', 'pv_head'),
  task('certificate.renew', 'admin_system'),
  task('shortages.reset_password', 'regulatory_affairs'),
  task('rep.review_versions', 'regulatory_affairs'),
  task('reconciliation.review', 'qa'),
  task('reconciliation.anomaly', 'regulatory_affairs'),
  task('validation_rules.review', 'regulatory_affairs'),
  task('email.send_manual', 'regulatory_affairs'),
  task('fax.send_manual', 'regulatory_affairs'),
];

/** Manifeste contractuel de M6. */
export const M6_CONTRACT_MANIFEST = defineManifest({
  module: 'm6',
  contractsVersion: '^0.3.0',
  permissions: [...M6_PERMISSIONS],
  entityTypes: [],
  deadlineRules: [...M6_DEADLINE_RULES],
  events: [...SUBMISSION_EVENTS],
  subscriptions: M6_SUBSCRIPTIONS.map(({ consumer, event }) => ({ consumer, event })),
  taskTypes: [...M6_TASK_TYPES],
  featureFlags: [...M6_FEATURE_FLAGS],
} satisfies BiovigilModuleManifest);
