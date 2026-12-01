/**
 * Vues des paquets et des validations (lots M6-06 à M6-11).
 *
 * @packageDocumentation
 */
import type { M6PackageView } from '@biovigil/contracts/m6';
import { packageSummary } from '../submissions/views.js';
import type {
  PackageFileRow,
  PackageRow,
  ValidationFindingRow,
  ValidationRunRow,
} from '../store/model.js';

/** Vue d'un constat. */
export function findingView(f: ValidationFindingRow) {
  return {
    id: f.id,
    runId: f.runId,
    ruleCode: f.ruleCode,
    severity: f.severity,
    ...(f.filePath ? { filePath: f.filePath } : {}),
    messageKey: f.messageKey,
    ...(f.messageParams ? { messageParams: f.messageParams } : {}),
    ...(f.acceptedById ? { acceptedById: f.acceptedById } : {}),
    ...(f.acceptedReason ? { acceptedReason: f.acceptedReason } : {}),
  };
}

/** Vue d'une exécution de validation. */
export function runView(run: ValidationRunRow, findings: readonly ValidationFindingRow[]) {
  return {
    id: run.id,
    packageId: run.packageId,
    rulesetCode: run.rulesetCode,
    rulesetVersion: run.rulesetVersion,
    startedAt: run.startedAt.toISOString(),
    ...(run.finishedAt ? { finishedAt: run.finishedAt.toISOString() } : {}),
    errorCount: run.errorCount,
    warningCount: run.warningCount,
    result: run.result,
    ...(run.reportDocumentVersionId
      ? { reportDocumentVersionId: run.reportDocumentVersionId }
      : {}),
    findings: findings.map(findingView),
  };
}

/** Dernière exécution de chaque jeu de règles. */
export function latestRuns<T extends { run: ValidationRunRow }>(runs: readonly T[]): T[] {
  const last = new Map<string, T>();
  for (const r of runs) last.set(r.run.rulesetCode, r);
  return [...last.values()];
}

/** Vue détaillée d'un paquet. */
export function packageView(
  p: PackageRow,
  files: readonly PackageFileRow[],
  runs: readonly { run: ValidationRunRow; findings: ValidationFindingRow[] }[],
): M6PackageView {
  return {
    ...packageSummary(p),
    ...(p.topLevelFolder ? { topLevelFolder: p.topLevelFolder } : {}),
    ...(p.regulatoryActivityType ? { regulatoryActivityType: p.regulatoryActivityType } : {}),
    ...(p.transactionDescription ? { transactionDescription: p.transactionDescription } : {}),
    ...(p.repTemplateVersion ? { repTemplateVersion: p.repTemplateVersion } : {}),
    ...(p.manifestDocumentVersionId
      ? { manifestDocumentVersionId: p.manifestDocumentVersionId }
      : {}),
    files: files.map((f) => ({
      id: f.id,
      relativePath: f.relativePath,
      fileName: f.fileName,
      bytes: f.bytes,
      sha256: f.sha256,
      md5: f.md5,
      mime: f.mime,
      ...(f.sourceDocumentVersionId ? { sourceDocumentVersionId: f.sourceDocumentVersionId } : {}),
      ...(f.pdfVersion ? { pdfVersion: f.pdfVersion } : {}),
      ...(f.pageCount !== undefined ? { pageCount: f.pageCount } : {}),
      ...(f.hasBookmarks !== undefined ? { hasBookmarks: f.hasBookmarks } : {}),
      ...(f.isSearchable !== undefined ? { isSearchable: f.isSearchable } : {}),
    })),
    latestValidationRuns: latestRuns(runs).map(({ run, findings }) => runView(run, findings)),
  };
}
