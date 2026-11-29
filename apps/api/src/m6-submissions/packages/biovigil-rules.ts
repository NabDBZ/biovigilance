/**
 * Règles BioVigil avant envoi (`BIOVIGIL_PRE`, lot M6-07) : dossier de premier niveau et chemins
 * (REQ-M6-013, C05), séquence eCTD attendue (REQ-M6-010 : la suivante de la dernière reçue),
 * paquet non vide, XML RT présent pour une transaction REP (REQ-M6-015).
 *
 * @packageDocumentation
 */
import { checkPaths, type RuleFinding } from '@biovigil/gateway';
import type { PackageRuleset, ValidationInput } from './validator.js';

/** Version du jeu de règles BioVigil. */
export const M6_BIOVIGIL_RULESET_VERSION = '1';

/** Autorités dont les transactions passent par le CESG avec le REP (REQ-M6-001). */
const REP_AUTHORITIES: readonly string[] = ['HC_MHPD', 'HC_PDD'];

/** Jeu de règles BioVigil. */
export const biovigilRuleset: PackageRuleset = {
  code: 'BIOVIGIL_PRE',
  applies: () => true,
  async run(input: ValidationInput) {
    const top = input.topLevelFolder;
    // Les longueurs C05 du non-eCTD relèvent du jeu `HC_NONECTD` ; en eCTD, le chemin ≤ 200
    // (FAQ CESG, REQ-M6-013) est une règle BioVigil (`BV-PATH-01`).
    const findings: RuleFinding[] = checkPaths(input.entries, top, input.format)
      .filter((f) => input.format === 'ectd' || !f.ruleCode.startsWith('NONECTD-'))
      .map((f) => (f.ruleCode === 'NONECTD-C05' ? { ...f, ruleCode: 'BV-PATH-01' } : f));
    if (input.entries.length === 0) {
      findings.push({
        ruleCode: 'BV-EMPTY-01',
        severity: 'error',
        messageKey: 'm6.findings.empty_package',
      });
    }
    if (input.format === 'ectd') {
      const expected = String((input.dossier?.lastSequence ?? -1) + 1).padStart(4, '0');
      if (input.pkg.sequence !== expected) {
        findings.push({
          ruleCode: 'BV-SEQ-01',
          severity: 'error',
          messageKey: 'm6.findings.unexpected_sequence',
          messageParams: { expected, found: input.pkg.sequence ?? '' },
        });
      }
    }
    if (REP_AUTHORITIES.includes(input.submission.authority) && !input.pkg.repRtFileRef) {
      findings.push({
        ruleCode: 'BV-REP-01',
        severity: 'error',
        messageKey: 'm6.findings.rep_rt_missing',
      });
    }
    return { rulesetCode: 'BIOVIGIL_PRE', rulesetVersion: M6_BIOVIGIL_RULESET_VERSION, findings };
  },
};
