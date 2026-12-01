/**
 * `pnpm --filter @biovigil/tools-contracts diff:contracts [--update]` — CI de différence de
 * contrats (lot M0-51) : compare l'OpenAPI M0 généré à la référence publiée
 * (`docs/contracts/baseline/m0.openapi.json`) ; échoue si un changement incompatible n'est pas
 * accompagné d'un incrément de version de `@biovigil/contracts`. `--update` republie la
 * référence (à la publication d'une version) et affiche la charge utile de
 * `core.contracts.released`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateM0OpenApiDocument } from '../../packages/contracts/src/openapi.js';
import {
  checkVersionBump,
  diffOpenApi,
  releasedPayload,
  type OpenApiLike,
} from './src/contract-diff.js';

const log = (...a: string[]): void => void process.stdout.write(`${a.join(' ')}\n`);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baselinePath = path.join(root, 'docs/contracts/baseline/m0.openapi.json');
const pkg = JSON.parse(
  readFileSync(path.join(root, 'packages/contracts/package.json'), 'utf8'),
) as {
  version: string;
};
const head = JSON.parse(JSON.stringify(generateM0OpenApiDocument(pkg.version))) as OpenApiLike;

if (process.argv.includes('--update') || !existsSync(baselinePath)) {
  const base = existsSync(baselinePath)
    ? (JSON.parse(readFileSync(baselinePath, 'utf8')) as OpenApiLike)
    : { paths: {} };
  mkdirSync(path.dirname(baselinePath), { recursive: true });
  writeFileSync(baselinePath, `${JSON.stringify(head, null, 1)}\n`);
  log(
    'Référence publiée ; core.contracts.released :',
    JSON.stringify(
      releasedPayload(pkg.version, 'packages/contracts/CHANGELOG.md', diffOpenApi(base, head)),
    ),
  );
} else {
  const base = JSON.parse(readFileSync(baselinePath, 'utf8')) as OpenApiLike;
  const changes = diffOpenApi(base, head);
  const verdict = checkVersionBump(base.info?.version ?? '0.0.0', pkg.version, changes);
  for (const c of changes)
    log(`${c.breaking ? 'INCOMPATIBLE' : 'compatible  '} ${c.where} : ${c.message}`);
  log(`${changes.length} changement(s) ; ${verdict.message}`);
  if (!verdict.ok) process.exit(1);
}
