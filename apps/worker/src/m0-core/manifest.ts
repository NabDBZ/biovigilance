/**
 * Manifestes chargés par le travailleur : M0 (événements `core.*` publiés par l'outbox) et les
 * manifestes de modules déjà publiés dans `@biovigil/contracts` (M1, M4, M6), dont les
 * abonnements déclarés font foi pour le répartiteur (04 §3.2, règle 3).
 *
 * Le manifeste complet de M0 (permissions, types d'entités, règles `CORE_*`) est assemblé par
 * `apps/api` (M0-09) ; le travailleur n'a besoin que des événements : le cycle des échéances
 * exécute le plan figé de chaque échéance (`rule_snapshot`), sans relire les règles.
 *
 * @packageDocumentation
 */
import {
  CORE_EVENTS,
  defineManifest,
  m1,
  m4,
  m6,
  type BiovigilModuleManifest,
  type NotificationTemplateDef,
} from '@biovigil/contracts';

/** Manifeste M0 vu par le travailleur. */
export function m0WorkerManifest(
  notificationTemplates: NotificationTemplateDef[] = [],
): BiovigilModuleManifest {
  return defineManifest({
    module: 'm0',
    contractsVersion: '^0.2.0',
    permissions: [],
    entityTypes: [],
    deadlineRules: [],
    events: [...CORE_EVENTS],
    notificationTemplates,
  });
}

/** Manifestes des modules publiés dans les contrats. */
export const MODULE_MANIFESTS: readonly BiovigilModuleManifest[] = [
  m1.M1_MANIFEST,
  m4.m4Manifest,
  m6.M6_CONTRACT_MANIFEST,
];
