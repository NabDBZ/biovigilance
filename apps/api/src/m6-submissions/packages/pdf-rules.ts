/**
 * Jeu de contrôles PDF (`PDF`, lot M6-09) sur chaque PDF du paquet (REQ-M6-017 : B01 à B49,
 * codes BioVigil tant que la correspondance n'est pas confirmée, QO-27).
 *
 * @packageDocumentation
 */
import { PDF_RULESET_VERSION, inspectPdf, validatePdf } from '@biovigil/gateway';
import type { PackageRuleset } from './validator.js';

/** Jeu `PDF`. */
export const pdfRuleset: PackageRuleset = {
  code: 'PDF',
  applies: (input) => input.entries.some((e) => e.mime === 'application/pdf'),
  async run(input) {
    const findings = input.entries
      .filter((e) => e.mime === 'application/pdf')
      .flatMap((e) => validatePdf(e.path, inspectPdf(e.bytes)));
    return { rulesetCode: 'PDF', rulesetVersion: PDF_RULESET_VERSION, findings };
  },
};
