/**
 * Permissions techniques nominatives d'un compte de service (M0 §4.2 : « uniquement des
 * permissions techniques nominatives (ex. `m6.submission.mark_sent`). Ils ne signent jamais »).
 *
 * Règle prudente : une permission de module (`m1` … `m7`) qui n'est pas une signature, ou une
 * permission de **lecture** de M0. Toute permission de signature, d'approbation, de démasquage, de
 * gestion des utilisateurs, des rôles ou des paramètres est refusée.
 *
 * @packageDocumentation
 */
import { PERMISSION_CODE_PATTERN } from '@biovigil/contracts';
import { isSigningPermission } from '../authz/core-policies.js';

/** Permissions de lecture de M0 permises à un compte de service. */
export const SERVICE_ACCOUNT_CORE_PERMISSIONS: readonly string[] = [
  'core.document.read',
  'core.referential.read',
  'core.deadline.read',
  'core.search.use',
];

/** Motif de refus d'une permission technique, ou `undefined` si elle est permise. */
export function technicalPermissionProblem(code: string): string | undefined {
  if (!PERMISSION_CODE_PATTERN.test(code)) return 'invalid';
  if (isSigningPermission(code)) return 'signing';
  const [prefix, , action = ''] = code.split('.');
  if (prefix === 'core') {
    return SERVICE_ACCOUNT_CORE_PERMISSIONS.includes(code) ? undefined : 'core_not_technical';
  }
  if (/^(approve|unmask|manage)/.test(action)) return 'privileged_action';
  return undefined;
}

/** Vrai si la permission peut être donnée à un compte de service. */
export function isTechnicalPermission(code: string): boolean {
  return technicalPermissionProblem(code) === undefined;
}
