/**
 * Validation avant envoi d'un paquet assemblé (§3.1 étape 6) : interface commune des jeux de
 * règles et persistance des exécutions (`M6ValidationRun`, `M6ValidationFinding`). Chaque jeu
 * de règles porte son code et sa version (§12 « Règles de validation »).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext } from '@biovigil/contracts';
import type { M6RulesetCode } from '@biovigil/contracts/m6';
import { countBySeverity, type RuleFinding, type TreeEntry } from '@biovigil/gateway';
import { newId, type M6Platform } from '../common/platform.js';
import type {
  DossierRow,
  PackageRow,
  SubmissionRow,
  ValidationFindingRow,
  ValidationRunRow,
} from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Contexte d'une validation. */
export interface ValidationInput {
  ctx: RequestContext;
  pkg: PackageRow;
  submission: SubmissionRow;
  /** Absent pour un canal sans dossier (courriel, portail, télécopie, courrier). */
  dossier?: DossierRow;
  topLevelFolder: string;
  format: 'ectd' | 'non_ectd';
  entries: readonly TreeEntry[];
}

/** Résultat d'un jeu de règles. */
export interface RulesetResult {
  rulesetCode: M6RulesetCode;
  rulesetVersion: string;
  findings: RuleFinding[];
}

/** Jeu de règles. */
export interface PackageRuleset {
  readonly code: M6RulesetCode;
  /** Vrai si le jeu s'applique au paquet (ex. eCTD seulement). */
  applies(input: ValidationInput): boolean;
  run(input: ValidationInput): Promise<RulesetResult>;
}

/** Exécutions enregistrées. */
export interface PersistedRun {
  run: ValidationRunRow;
  findings: ValidationFindingRow[];
}

/** Exécute les jeux applicables. */
export async function runRulesets(
  rulesets: readonly PackageRuleset[],
  input: ValidationInput,
): Promise<RulesetResult[]> {
  const out: RulesetResult[] = [];
  for (const r of rulesets) if (r.applies(input)) out.push(await r.run(input));
  return out;
}

/** Enregistre les exécutions (dans la transaction). */
export async function persistRuns(
  p: M6Platform,
  store: M6Store,
  tctx: TxRequestContext,
  packageId: PackageRow['id'],
  results: readonly RulesetResult[],
): Promise<PersistedRun[]> {
  const now = p.clock.now();
  const out: PersistedRun[] = [];
  for (const r of results) {
    const counts = countBySeverity(r.findings);
    const run: ValidationRunRow = {
      id: newId(p.clock),
      packageId,
      rulesetCode: r.rulesetCode,
      rulesetVersion: r.rulesetVersion,
      startedAt: now,
      finishedAt: now,
      errorCount: counts.errors,
      warningCount: counts.warnings,
      result: counts.errors ? 'fail' : 'pass',
    };
    const findings: ValidationFindingRow[] = r.findings.map((f) => ({
      id: newId(p.clock),
      runId: run.id,
      ruleCode: f.ruleCode,
      severity: f.severity,
      ...(f.filePath ? { filePath: f.filePath } : {}),
      messageKey: f.messageKey,
      ...(f.messageParams ? { messageParams: f.messageParams } : {}),
    }));
    await store.insertValidationRun(tctx, run, findings);
    out.push({ run, findings });
  }
  return out;
}
