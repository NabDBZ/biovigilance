/**
 * Jeu de règles de Santé Canada **non-eCTD v5.3** (`HC_NONECTD`, lot M6-08) : règles
 * d'arborescence du moteur `@biovigil/gateway` (A01, A03, A08, C05, I10) et règles du XML REP
 * (I06, I08, I09, I11) rejouées sur les fichiers RT et PI du paquet.
 *
 * @packageDocumentation
 */
import { M6_FLAG_NONECTD_EXTENSIONS_CONFIRMED } from '@biovigil/contracts/m6';
import { NONECTD_RULESET_VERSION, validateNonEctd, type RuleFinding } from '@biovigil/gateway';
import type { M6ModuleOptions } from '../common/options.js';
import type { M6Platform } from '../common/platform.js';
import type { RepXmlService } from './rep.service.js';
import type { PackageRuleset, ValidationInput } from './validator.js';

/** Constats REP du paquet (RT et PI importés), pour un format donné. */
export async function repFindings(
  rep: RepXmlService,
  input: ValidationInput,
): Promise<RuleFinding[]> {
  const out: RuleFinding[] = [];
  for (const [kind, ref] of [
    ['rt', input.pkg.repRtFileRef],
    ['pi', input.pkg.repPiFileRef],
  ] as const) {
    if (!ref) continue;
    const a = await rep.analyze(input.ctx, input.pkg, kind, ref as never);
    out.push(...a.findings.filter((f) => f.ruleCode !== 'REP-NAME'));
  }
  return out;
}

/** Jeu `HC_NONECTD`. */
export function nonEctdRuleset(
  p: M6Platform,
  rep: RepXmlService,
  options: M6ModuleOptions = {},
): PackageRuleset {
  return {
    code: 'HC_NONECTD',
    applies: (input) => input.format === 'non_ectd',
    async run(input) {
      const confirmed = await p.settings.flag(M6_FLAG_NONECTD_EXTENSIONS_CONFIRMED);
      const tree = {
        topLevelFolder: input.topLevelFolder,
        files: input.entries.map((e) => ({ path: e.path, size: e.bytes.length })),
      };
      const findings = [
        ...validateNonEctd(tree, {
          ...(options.nonEctd?.allowedExtensions
            ? { allowedExtensions: options.nonEctd.allowedExtensions }
            : {}),
          extensionsConfirmed: confirmed,
        }),
        ...(await repFindings(rep, input)),
      ];
      return { rulesetCode: 'HC_NONECTD', rulesetVersion: NONECTD_RULESET_VERSION, findings };
    },
  };
}
