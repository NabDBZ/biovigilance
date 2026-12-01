/**
 * Génère `fixture-kpi.json` (jeu fixe de M8, REQ-M8-004) à partir de `fixture-kpi.ts` :
 * `pnpm --filter @biovigil/db exec tsx seed/m8/generate.ts`.
 */
import { writeFileSync } from 'node:fs';
import { buildFixture, FIXTURE_PERIOD, FIXTURE_REF } from './fixture-kpi.js';

const out = new URL('./fixture-kpi.json', import.meta.url);
writeFileSync(
  out,
  `${JSON.stringify({ ref: FIXTURE_REF, period: FIXTURE_PERIOD, facts: buildFixture() }, null, 2)}\n`,
);
process.stdout.write(`Jeu fixe écrit : ${out.pathname}\n`);
