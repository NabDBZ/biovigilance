#!/usr/bin/env node
/**
 * INT-01 — préparation du harnais en CI (`docker/e2e`) : migrations, jeu synthétique commun et
 * identité AS2 de bac à sable (`BIOMED-SYNTH`) dans `HARNESS_CERT_DIR` (défaut `/certs`).
 * Refusé en production. Données 100 % synthétiques.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const certDir = process.env.HARNESS_CERT_DIR ?? '/certs';
if (process.env.NODE_ENV === 'production') throw new Error('préparation refusée en production');

function run(argv) {
  const r = spawnSync('pnpm', argv, { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (r.status !== 0) throw new Error(`échec : pnpm ${argv.join(' ')}`);
}

run(['--filter', '@biovigil/db', 'exec', 'prisma', 'migrate', 'deploy']);
run(['--filter', '@biovigil/db', 'exec', 'tsx', 'seed/synthetic/index.ts']);
run(['--filter', '@biovigil/db', 'exec', 'tsx', 'seed/synthetic-cross/index.ts']);
mkdirSync(certDir, { recursive: true });
const cert = path.join(certDir, 'biovigil.cert.pem');
if (!existsSync(cert)) {
  run([
    '--filter',
    '@biovigil/m6-simulator',
    'exec',
    'node',
    '-e',
    `import('@biovigil/gateway').then(({ generateTestIdentity }) => {
      const fs = require('node:fs');
      const id = generateTestIdentity('BIOMED-SYNTH');
      fs.writeFileSync(${JSON.stringify(cert)}, id.certPem);
      fs.writeFileSync(${JSON.stringify(path.join(certDir, 'biovigil.key.pem'))}, id.keyPem, { mode: 0o600 });
    })`,
  ]);
}
process.stdout.write('[e2e-harness] préparation terminée\n');
