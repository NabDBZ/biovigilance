/**
 * `pnpm --filter @biovigil/tools-contracts lint:registry` — lint des registres transverses
 * (lot M0-59, `03_plan_agents.md` §7, barrière CI) :
 * 1. RULE_CODE : préfixe `CORE_`/`M<n>_` du module et unicité ;
 * 2. événements déclarés dans `packages/contracts/src/events/**` : préfixe du module émetteur
 *    et inscription au registre 04 §3.3 ;
 * 3. registre généré synchronisé avec `docs/specs/04_registres_transverses.md`.
 * Sortie non nulle si un contrôle échoue.
 */
import * as contracts from '../../packages/contracts/src/index.js';
import { readRegistryMarkdown } from './src/generate.js';
import {
  collectEventDefs,
  lintEventDefs,
  lintRegistries,
  lintRegistrySync,
  registryStats,
} from './src/lint.js';

const defs = collectEventDefs(contracts as unknown as Record<string, unknown>);
const errors = [
  ...lintRegistries(),
  ...lintEventDefs(defs),
  ...(await lintRegistrySync(await readRegistryMarkdown())),
];
const stats = registryStats();
process.stdout.write(
  `Registres : ${stats.ruleCodes} RULE_CODE (${stats.ruleRows} lignes, ${stats.activeRules} actifs), ${stats.prefixes} préfixes, ${stats.events} événements ; ${defs.length} schémas d'événements déclarés dans les contrats.\n`,
);
if (errors.length > 0) {
  process.stderr.write(`Lint des registres : ${errors.length} erreur(s)\n${errors.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('Lint des registres : conforme.\n');
