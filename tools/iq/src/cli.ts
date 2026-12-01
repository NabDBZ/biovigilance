/**
 * Ligne de commande de l'IQ : `tsx src/cli.ts --expected attendu.json --facts faits.json
 * [--out dossier]`. Écrit `iq-report.json` et `iq-report.md` ; code de sortie 1 si l'IQ est non
 * conforme (le pipeline rejette la version).
 *
 * @packageDocumentation
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runIq, toMarkdown, type IqExpected, type IqFacts } from './index.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const expectedPath = arg('expected');
const factsPath = arg('facts');
if (!expectedPath || !factsPath) {
  process.stderr.write(
    'usage : iq --expected <attendu.json> --facts <faits.json> [--out <dossier>]\n',
  );
  process.exit(2);
}
const report = runIq(
  JSON.parse(readFileSync(expectedPath, 'utf8')) as IqExpected,
  JSON.parse(readFileSync(factsPath, 'utf8')) as IqFacts,
);
const out = arg('out') ?? '.';
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'iq-report.json'), JSON.stringify(report, null, 2) + '\n');
writeFileSync(join(out, 'iq-report.md'), toMarkdown(report));
process.stdout.write(
  `IQ ${report.passed ? 'conforme' : 'NON CONFORME'} (${report.checks.filter((c) => !c.ok).length} écart(s))\n`,
);
process.exit(report.passed ? 0 : 1);
