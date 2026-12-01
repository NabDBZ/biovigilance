/** Validation : XSD + règles métier, combinées pour un lot R3. */
import type { BatchInput } from '../model/index.js';
import { serializeR3 } from '../r3/serializer/index.js';
import { validateBatch, type RuleOptions } from './ich-rules/rules.js';
import { mergeReports, type ValidationReport } from './report.js';
import type { XsdProvider } from './xsd/provider.js';
import { validateXsd } from './xsd/validate.js';

export * from './report.js';
export * from './ich-rules/rules.js';
export * from './xsd/provider.js';
export * from './xsd/validate.js';

export interface R3ValidationResult {
  xml?: string;
  report: ValidationReport;
}

/**
 * Valide le modèle et les règles, sérialise en R3 puis valide la XSD. Aucun XML n'est retourné
 * si le modèle ou une règle bloquante échoue (le message passe à `validation_failed`).
 */
export async function generateAndValidateR3(
  batch: BatchInput,
  xsd: XsdProvider,
  opts: RuleOptions = {},
): Promise<R3ValidationResult> {
  const rules = validateBatch(batch, opts);
  if (!rules.valid) return { report: rules };
  const xml = serializeR3(batch);
  const xsdReport = await validateXsd(xml, xsd);
  return { xml, report: mergeReports(rules, xsdReport) };
}
