/**
 * Signature et verrouillage du paquet (lot M6-11 ; §3.1 étape 7, §3.4, REQ-M6-037) : un paquet
 * ne se signe que `validated`, sans erreur en attente et avec chaque avertissement accepté
 * (raison d'un signataire autorisé) dans la dernière exécution de chaque jeu de règles. Après
 * la signature `submitted`, le paquet est immuable (WORM) ; toute correction ouvre une nouvelle
 * version (`editablePackage`, rejet de Santé Canada).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { signBlock } from '@biovigil/gateway';
import { m6Fail } from '../common/platform.js';
import type { PackageRow, ValidationFindingRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import { latestRuns } from './views.js';

/** Constats en attente des dernières exécutions. */
export interface PendingFindings {
  errors: ValidationFindingRow[];
  unacceptedWarnings: ValidationFindingRow[];
  runs: number;
}

/** Constats en attente d'un paquet. */
export async function pendingFindings(store: M6Store, packageId: UUID): Promise<PendingFindings> {
  const runs = latestRuns(await store.listValidationRuns(packageId));
  const all = runs.flatMap((r) => r.findings);
  return {
    errors: all.filter((f) => f.severity === 'error'),
    unacceptedWarnings: all.filter((f) => f.severity === 'warning' && !f.acceptedById),
    runs: runs.length,
  };
}

/** Refuse la signature d'un paquet non signable (motif typé, codes de règles sans PII). */
export async function assertSignableValidation(store: M6Store, pkg: PackageRow): Promise<void> {
  const pending = await pendingFindings(store, pkg.id);
  const block = signBlock({
    status: pkg.status,
    validationRuns: pending.runs,
    errors: pending.errors.length,
    unacceptedWarnings: pending.unacceptedWarnings.length,
  });
  if (block === 'NOT_VALIDATED') {
    m6Fail('PACKAGE_INVALID_STATE', { packageId: pkg.id, status: pkg.status });
  }
  if (block === 'VALIDATION_ERRORS_PENDING') {
    m6Fail('VALIDATION_ERRORS_PENDING', {
      packageId: pkg.id,
      ruleCodes: [...new Set(pending.errors.map((f) => f.ruleCode))],
    });
  }
  if (block === 'WARNINGS_NOT_ACCEPTED') {
    m6Fail('WARNINGS_NOT_ACCEPTED', {
      packageId: pkg.id,
      findingIds: pending.unacceptedWarnings.map((f) => f.id),
    });
  }
}
