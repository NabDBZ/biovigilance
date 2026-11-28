import type { Namespace } from '@biovigil/i18n';

/** Codes des modules BioVigil (01_architecture.md §4 ; M8 ajouté par PROMPT_demarrage §3). */
export const MODULE_CODES = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'] as const;
export type ModuleCode = (typeof MODULE_CODES)[number];

/** Espace de noms i18n et préfixe de permission d'un module (M0 = `core`). */
export function namespaceOf(module: ModuleCode): Namespace {
  return module === 'm0' ? 'core' : module;
}

export function moduleOrder(module: ModuleCode): number {
  return MODULE_CODES.indexOf(module);
}

/**
 * Vérifie qu'une clé (i18n, permission, identifiant de widget) appartient à l'espace de noms
 * du module qui la déclare : un module ne déclare que sous son préfixe (CLAUDE.md §3).
 */
export function assertOwnedKey(module: ModuleCode, key: string, what: string): void {
  const prefix = `${namespaceOf(module)}.`;
  if (!key.startsWith(prefix)) {
    throw new Error(`${what} « ${key} » : le module ${module} ne déclare que sous « ${prefix} »`);
  }
}
