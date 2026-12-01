/**
 * Manifeste de M3 (M0 §7.1.2) : permissions, types d'entités, règles d'échéance, classe de
 * conservation, événements publiés, abonnements (colonnes 3 et 4 du registre 04 §3.3) et
 * indicateurs de configuration (INT-15).
 *
 * @packageDocumentation
 */
import type { UUID } from '../common.js';
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type EventSubscriptionDef,
} from '../manifest.js';
import type { TaskTypeDef } from '../tasks.js';
import { M3_EVENTS } from '../events/m3.js';
import { M3_DEADLINE_RULES, M3_RETENTION_CLASSES } from '../deadlines/m3.js';
import { M3_FEATURE_FLAGS, M3_PERMISSIONS } from './permissions.js';

/** Plage de version des contrats attendue par M3. */
export const M3_CONTRACTS_VERSION = '^0.3.0';

function entity(
  type: string,
  path: (id: UUID) => string,
  piiPaths: string[] = [],
  searchable = false,
): EntityTypeDef {
  return {
    module: 'm3',
    type,
    labelKey: `m3.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: 'M3_LIT_RETENTION_25Y',
    urlPath: path,
    searchable,
  };
}

/** Types d'entités de M3 (seule PII : contact de l'auteur correspondant, chiffré et masqué). */
export const M3_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('m3_lit_source', (id) => `/m3/sources/${id}`),
  entity('m3_lit_strategy', (id) => `/m3/strategies/${id}`, [], true),
  entity('m3_lit_run', (id) => `/m3/runs/${id}`),
  entity('m3_article', (id) => `/m3/articles/${id}`, ['$.correspondingAuthorContact'], true),
  entity('m3_screening', (id) => `/m3/screening/${id}`),
  entity('m3_article_outcome', (id) => `/m3/outcomes/${id}`),
  entity('m3_article_copy', (id) => `/m3/copies/${id}`),
  entity('m3_copyright_licence', (id) => `/m3/licences/${id}`),
  entity('m3_local_source_review', (id) => `/m3/local-sources/reviews/${id}`),
];

/**
 * Abonnements de M3. Les 6 premiers figurent au §8 de la spec (colonne 3) ; les 3 suivants sont
 * annoncés par l'émetteur (colonne 4) et ajoutés par M3-02.
 */
export const M3_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  { consumer: 'm3.outcome_case_link', event: 'icsr.case.created' },
  { consumer: 'm3.outcome_case_nullified', event: 'icsr.case.nullified' },
  { consumer: 'm3.strategy_review_on_signal', event: 'safety.signal.validated' },
  { consumer: 'm3.period_summary_on_lock', event: 'safety.report.data_locked' },
  { consumer: 'm3.deadline_missed_justification', event: 'core.deadline.missed' },
  { consumer: 'm3.din_first_sale_refresh', event: 'core.presentation.din_status_changed' },
  // Annoncés par l'émetteur (colonne 4), ajoutés par M3-02
  { consumer: 'm3.import_item_confirmed', event: 'core.import.item_confirmed' },
  { consumer: 'm3.meddra_version_activated', event: 'icsr.meddra_version.activated' },
  { consumer: 'm3.signal_not_validated', event: 'safety.signal.not_validated' },
];

/** Types de tâches créés par M3. */
export const M3_TASK_TYPES: readonly TaskTypeDef[] = [
  {
    code: 'm3.manual_import',
    module: 'm3',
    titleKey: 'm3.tasks.manual_import',
    defaultRole: 'pv_specialist',
    requiresOutcome: true,
  },
];

/** Manifeste de M3. */
export const M3_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm3',
  contractsVersion: M3_CONTRACTS_VERSION,
  permissions: [...M3_PERMISSIONS],
  entityTypes: [...M3_ENTITY_TYPES],
  deadlineRules: [...M3_DEADLINE_RULES],
  events: [...M3_EVENTS],
  subscriptions: [...M3_SUBSCRIPTIONS],
  retentionClasses: [...M3_RETENTION_CLASSES],
  taskTypes: [...M3_TASK_TYPES],
  featureFlags: [...M3_FEATURE_FLAGS],
  navigation: [
    {
      key: 'm3.screening',
      labelKey: 'm3.nav.screening',
      href: '/m3/screening',
      requiredPermission: 'm3.screening.decide',
      order: 10,
    },
    {
      key: 'm3.strategies',
      labelKey: 'm3.nav.strategies',
      href: '/m3/strategies',
      requiredPermission: 'm3.strategy.read',
      order: 20,
    },
  ],
});
