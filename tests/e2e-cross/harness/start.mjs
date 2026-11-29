#!/usr/bin/env node
/**
 * INT-01 — harnais de bout en bout local (sans Docker), sur le modèle de `tools/dev` :
 *
 * 1. identité AS2 de bac à sable de BioVigil (`BIOMED-SYNTH`, certificat autosigné de test)
 *    générée dans `tests/e2e-cross/harness/.data/` ;
 * 2. `pnpm dev:all` (base, migrations, jeu synthétique, émetteur OIDC de développement, API,
 *    travailleur, web) — sauf `--sim-only` ;
 * 3. simulateur M6 (`tools/m6-simulator`, FDA ESG / HC / Canada Vigilance) sur 127.0.0.1:4080,
 *    accusés renvoyés vers `http://127.0.0.1:4000/api/v1/m6/inbound/as2` ;
 * 4. attente des sondes de santé, puis arrêt propre de tous les processus sur Ctrl+C.
 *
 * Aucune transmission réelle (le simulateur refuse toute URL hors boucle locale) ; données 100 %
 * synthétiques. En CI : `docker compose -f docker/e2e/docker-compose.yml up`.
 *
 * Usage : `node tests/e2e-cross/harness/start.mjs [--sim-only] [--skip-build] [--no-web]`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DATA = path.join(ROOT, 'tests/e2e-cross/harness/.data');
const args = new Set(process.argv.slice(2));
const PORTS = { api: 4000, web: 3000, sim: 4080 };
const DEV_DATABASE_URL = 'postgresql://biovigil:biovigil@localhost:5432/biovigil_dev';
const log = (m) => process.stdout.write(`[e2e-harness] ${m}\n`);

if (process.env.NODE_ENV === 'production') {
  log('refusé en production');
  process.exit(1);
}

/** Identité AS2 de bac à sable (générée par `@biovigil/gateway`, dans le paquet du simulateur). */
function ensureIdentity() {
  mkdirSync(DATA, { recursive: true });
  const cert = path.join(DATA, 'biovigil.cert.pem');
  if (existsSync(cert)) return cert;
  const script = `import('@biovigil/gateway').then(({ generateTestIdentity }) => {
    const fs = require('node:fs');
    const id = generateTestIdentity('BIOMED-SYNTH');
    fs.writeFileSync(${JSON.stringify(cert)}, id.certPem);
    fs.writeFileSync(${JSON.stringify(path.join(DATA, 'biovigil.key.pem'))}, id.keyPem, { mode: 0o600 });
  })`;
  const r = spawnSync(
    'pnpm',
    ['--filter', '@biovigil/m6-simulator', 'exec', 'node', '-e', script],
    {
      cwd: ROOT,
      stdio: 'inherit',
    },
  );
  if (r.status !== 0) throw new Error('génération de l’identité AS2 impossible');
  return cert;
}

const children = [];
function start(name, cmd, argv, env = {}) {
  const child = spawn(cmd, argv, { cwd: ROOT, env: { ...process.env, ...env }, stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    if (!stopping) log(`${name} arrêté (${code ?? signal})`);
  });
  children.push(child);
  return child;
}

async function waitFor(url, label, timeoutMs = 180_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return log(`${label} prêt (${url})`);
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(`${label} injoignable : ${url}`);
}

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  log('arrêt…');
  for (const c of children) c.kill('SIGTERM');
  setTimeout(() => process.exit(code), 1_500);
}
process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));

try {
  const cert = ensureIdentity();
  const simMain = path.join(ROOT, 'tools/m6-simulator/dist/main.js');
  if (!existsSync(simMain)) {
    log('construction du simulateur M6…');
    spawnSync('pnpm', ['turbo', 'run', 'build', '--filter=@biovigil/m6-simulator...'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
  }
  start('simulateur M6', 'node', [simMain], {
    M6_SIM_PORT: String(PORTS.sim),
    M6_SIM_PARTNER_CERT: cert,
    M6_SIM_CERT_DIR: DATA,
    M6_SIM_INBOUND_URL: `http://127.0.0.1:${PORTS.api}/api/v1/m6/inbound/as2`,
  });
  if (!args.has('--sim-only')) {
    // Base, migrations et jeu synthétique de `dev:all`, puis jeu commun inter-modules (INT-01) :
    // acteur système, compte de service de M1, classement des messages E2B.
    const prep = spawnSync('pnpm', ['dev:all', '--', '--prepare-only', '--skip-build'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    if (prep.status !== 0) throw new Error('préparation de la base impossible');
    const cross = spawnSync(
      'pnpm',
      ['--filter', '@biovigil/db', 'exec', 'tsx', 'seed/synthetic-cross/index.ts'],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? DEV_DATABASE_URL },
      },
    );
    if (cross.status !== 0) throw new Error('jeu synthétique commun impossible');
    const devArgs = ['dev:all'];
    if (args.has('--skip-build')) devArgs.push('--', '--skip-build');
    if (args.has('--no-web')) devArgs.push(...(devArgs.includes('--') ? [] : ['--']), '--no-web');
    start('pile BioVigil (dev:all)', 'pnpm', devArgs, {
      // Bac à sable de M6 : canal CVP vers le simulateur local (lu au montage de M6).
      M6_SANDBOX_CVP_URL: `http://127.0.0.1:${PORTS.sim}/cvp/as2`,
      M6_SANDBOX_AS2_CERT: cert,
      M6_SANDBOX_AS2_KEY: path.join(DATA, 'biovigil.key.pem'),
      M6_SANDBOX_PARTNER_CERT: path.join(DATA, 'simulator.cert.pem'),
      M6_DISPATCH_EVERY_MS: '1000',
      // Profil Santé Canada du bac à sable : identifiants synthétiques, R3 validé par la XSD de test.
      HC_CV_FORMAT: 'R3',
      HC_CV_SENDER_ID: 'BIOMED-SYNTH',
      HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
    });
    await waitFor(`http://127.0.0.1:${PORTS.api}/api/v1/health`, 'API');
    if (!args.has('--no-web')) await waitFor(`http://127.0.0.1:${PORTS.web}/fr`, 'web');
  }
  log(`simulateur M6 : http://127.0.0.1:${PORTS.sim} (certificat dans ${DATA})`);
  log('harnais prêt — Ctrl+C pour arrêter');
} catch (error) {
  log(`échec : ${error instanceof Error ? error.message : 'erreur'}`);
  stop(1);
}
