/**
 * `pnpm --filter @biovigil/tools-import plan -- <dossier-source> [sortie.json]` — plan du premier
 * lot d'import (M0-54). Lit seulement le dossier fourni ; n'écrit que le plan demandé.
 */
import { writeFileSync } from 'node:fs';
import { buildBatchPlan } from './plan.js';

const [source, out] = process.argv.slice(2);
if (!source) {
  process.stderr.write('usage : plan <dossier-source> [sortie.json]\n');
  process.exit(2);
}
const plan = buildBatchPlan(source);
const json = `${JSON.stringify(plan, null, 2)}\n`;
if (out) writeFileSync(out, json);
else process.stdout.write(json);
process.stderr.write(
  `${plan.items.length} fichier(s) planifié(s) ; sources absentes : ${plan.missingSources.length}\n`,
);
if (plan.missingSources.length > 0) process.exit(1);
