/**
 * Rapport de validation `{ ruleId, path, severity, message }`, stocké dans
 * `IcsrE2bMessage.ruleResults` : il ne doit contenir AUCUNE PII (seulement des identifiants
 * d'éléments E2B, des chemins et des messages génériques).
 */
export type Severity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  ruleId: string;
  /** Élément E2B (ex. `C.2.r.5`) ou chemin du modèle (ex. `e[1].term`) ou ligne XML. */
  path: string;
  severity: Severity;
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  issues: ValidationIssue[];
}

export function report(issues: ValidationIssue[]): ValidationReport {
  return { valid: !issues.some((i) => i.severity === 'error'), issues };
}

export function mergeReports(...reports: ValidationReport[]): ValidationReport {
  return report(reports.flatMap((r) => r.issues));
}
