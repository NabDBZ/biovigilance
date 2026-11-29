/**
 * Paquet modifiable (lots M6-06, M6-07, M6-11) : aucune suppression physique (CLAUDE.md §2) ;
 * un paquet déjà assemblé ou signé n'est jamais modifié en place. Toute modification ouvre une
 * **nouvelle version** `draft` (même soumission, même dossier, champs REP repris) et l'ancienne
 * passe à `superseded` (audité).
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import { audit, m6Fail, m6Ref, newId, type M6Platform } from '../common/platform.js';
import type { PackageRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** États dans lesquels un paquet peut être préparé (import REP, assemblage). */
const PREPARABLE = ['draft', 'assembled', 'validated', 'validation_failed'] as const;

/** Vrai si le paquet porte déjà des fichiers ou des validations (à versionner). */
async function hasContent(store: M6Store, pkg: PackageRow): Promise<boolean> {
  if (pkg.fileCount > 0) return true;
  return (await store.listValidationRuns(pkg.id)).length > 0;
}

/** Renvoie le paquet à modifier : lui-même s'il est vierge, sinon une nouvelle version. */
export async function editablePackage(
  p: M6Platform,
  store: M6Store,
  tctx: TxRequestContext,
  pkg: PackageRow,
  reason: string,
): Promise<PackageRow> {
  if (pkg.lockedAt || pkg.status === 'signed') m6Fail('PACKAGE_LOCKED', { packageId: pkg.id });
  if (!(PREPARABLE as readonly string[]).includes(pkg.status)) {
    m6Fail('PACKAGE_INVALID_STATE', { packageId: pkg.id, status: pkg.status });
  }
  if (!(await hasContent(store, pkg))) return pkg;
  const versions = await store.listPackages(pkg.submissionId);
  const next: PackageRow = {
    id: newId(p.clock),
    submissionId: pkg.submissionId,
    packageVersion: Math.max(...versions.map((v) => v.packageVersion)) + 1,
    ...(pkg.dossierId ? { dossierId: pkg.dossierId } : {}),
    ...(pkg.format ? { format: pkg.format } : {}),
    ...(pkg.sequence ? { sequence: pkg.sequence } : {}),
    ...(pkg.topLevelFolder ? { topLevelFolder: pkg.topLevelFolder } : {}),
    ...(pkg.regulatoryActivityType ? { regulatoryActivityType: pkg.regulatoryActivityType } : {}),
    ...(pkg.transactionDescription ? { transactionDescription: pkg.transactionDescription } : {}),
    ...(pkg.repRtFileRef ? { repRtFileRef: pkg.repRtFileRef } : {}),
    ...(pkg.repPiFileRef ? { repPiFileRef: pkg.repPiFileRef } : {}),
    ...(pkg.repTemplateVersion ? { repTemplateVersion: pkg.repTemplateVersion } : {}),
    totalBytes: 0,
    fileCount: 0,
    status: 'draft',
    createdById: pkg.createdById,
    createdAt: p.clock.now(),
  };
  await store.updatePackage(tctx, { ...pkg, status: 'superseded' });
  await store.insertPackage(tctx, next);
  await audit(p, tctx, {
    action: 'create',
    entity: m6Ref('submission_package', next.id),
    after: { packageVersion: next.packageVersion, status: 'draft', supersedes: pkg.id },
    reason,
  });
  return next;
}
