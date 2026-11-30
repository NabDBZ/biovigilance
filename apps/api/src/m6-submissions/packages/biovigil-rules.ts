/**
 * Règles BioVigil avant envoi (`BIOVIGIL_PRE`, lot M6-07) : dossier de premier niveau et chemins
 * (REQ-M6-013), paquet non vide, XML RT présent pour une transaction REP (REQ-M6-015).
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
    // Longueurs C05 (non-eCTD) et règles de séquence (eCTD) : jeux `HC_NONECTD` et `HC_ECTD`.
    const findings: RuleFinding[] =
      input.format === 'non_ectd'
        ? checkPaths(input.entries, top, input.format).filter((f) => f.ruleCode === 'BV-TLF-01')
        : [];
    if (input.entries.length === 0) {
      findings.push({
        ruleCode: 'BV-EMPTY-01',
        severity: 'error',
        messageKey: 'm6.findings.empty_package',
      });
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
