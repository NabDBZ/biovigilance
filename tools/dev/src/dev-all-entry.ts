/**
 * Point d'entrée de `pnpm dev:all`. Construit les paquets du monodépôt **avant** de charger
 * `dev-all.ts` : ce dernier importe statiquement des paquets (`@biovigil/identity`, données de
 * démonstration…) servis depuis leur `dist/`. Sans cette étape préalable, un clone neuf échoue
 * (`ERR_MODULE_NOT_FOUND`) avant même d'atteindre l'étape de construction.
 *
 * Options : celles de `dev-all.ts` ; `--skip-build` et `--prepare-only` sautent la construction.
 *
 * @packageDocumentation
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = new Set(process.argv.slice(2));

if (!args.has('--skip-build') && !args.has('--prepare-only')) {
  process.stdout.write('[dev:all] construction des paquets (turbo)…\n');
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'turbo',
      'run',
      'build',
      '--filter=@biovigil/tools-dev^...',
      '--filter=@biovigil/api^...',
      '--filter=@biovigil/worker^...',
      '--filter=@biovigil/web^...',
      '--filter=@biovigil/m6-simulator...',
    ],
    { cwd: REPO_ROOT, stdio: 'inherit' },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
  // Déjà construit : `dev-all.ts` ne relance pas la construction.
  process.env.BIOVIGIL_DEV_ALL_BUILT = '1';
}

await import('./dev-all.js');
