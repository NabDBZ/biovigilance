/**
 * `pnpm --filter @biovigil/tools-contracts lint:registry` — lint des registres transverses
 * (lots M0-59 et M0-59b, `03_plan_agents.md` §7, barrière CI) :
 * 1. RULE_CODE : préfixe `CORE_`/`M<n>_` du module et unicité ;
 * 2. événements déclarés dans les contrats (point d'entrée et sous-chemins `m1`, `m2`, `m3`, `m4`, `m5`, `m6`, `m7`) :
 *    préfixe du module émetteur et inscription au registre 04 §3.3 ;
 * 3. registre généré synchronisé avec `docs/specs/04_registres_transverses.md` ;
 * 4. lignes « Synthèse » du §2 et du §3.3 exactes ;
 * 5. manifestes réels de M1 à M8 conformes (règles, événements, abonnements, flags).
 * Sortie non nulle si un contrôle échoue.
 */
import * as contracts from '../../packages/contracts/src/index.js';
import * as m1 from '../../packages/contracts/src/m1/index.js';
import * as m2 from '../../packages/contracts/src/m2/index.js';
import * as m3 from '../../packages/contracts/src/m3/index.js';
import * as m4 from '../../packages/contracts/src/m4/index.js';
import * as m5 from '../../packages/contracts/src/m5/index.js';
import * as m6 from '../../packages/contracts/src/m6/index.js';
import * as m7 from '../../packages/contracts/src/m7/index.js';
import * as m8 from '../../packages/contracts/src/m8/index.js';
import { readRegistryMarkdown } from './src/generate.js';
import {
  collectEventDefs,
  lintEventDefs,
  lintManifests,
  lintRegistries,
  lintRegistrySummaries,
  lintRegistrySync,
  registryStats,
} from './src/lint.js';

const namespaces = [contracts, m1, m2, m3, m4, m5, m6, m7, m8] as unknown as Record<
  string,
  unknown
>[];
const defs = [
  ...new Map(namespaces.flatMap(collectEventDefs).map((d) => [d.name, d] as const)).values(),
];
const manifests = [
  m1.M1_MANIFEST,
  m2.M2_MANIFEST,
  m3.M3_MANIFEST,
  m4.m4Manifest,
  m5.M5_MANIFEST,
  m6.M6_CONTRACT_MANIFEST,
  m7.M7_MANIFEST,
  m8.M8_MANIFEST,
];
const markdown = await readRegistryMarkdown();
const errors = [
  ...lintRegistries(),
  ...lintEventDefs(defs),
  ...(await lintRegistrySync(markdown)),
  ...lintRegistrySummaries(markdown),
  ...lintManifests(manifests),
];
const stats = registryStats();
process.stdout.write(
  `Registres : ${stats.ruleCodes} RULE_CODE (${stats.ruleRows} lignes, ${stats.activeRules} actifs), ${stats.prefixes} préfixes, ${stats.events} événements (${stats.retiredEvents} retirés) ; ${defs.length} schémas d'événements déclarés dans les contrats ; manifestes réels : ${manifests.map((m) => m.module).join(', ')}.\n`,
);
if (errors.length > 0) {
  process.stderr.write(`Lint des registres : ${errors.length} erreur(s)\n${errors.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('Lint des registres : conforme.\n');
