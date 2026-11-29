/**
 * `pnpm dev:all` — démarrage local de bout en bout (démonstration D1), données 100 % synthétiques :
 *
 * 1. construction des paquets (sauf `--skip-build`) ;
 * 2. base `biovigil_dev` créée au besoin, migrations, jeu synthétique, catalogue des rôles ;
 * 3. émetteur OIDC de développement (`DevOidcIssuer`, http://127.0.0.1:4100) : un compte par rôle,
 *    MFA simulée, page de choix du compte ;
 * 4. API (http://localhost:4000), travailleur et web (http://localhost:3000, `next dev`).
 *
 * Options : `--skip-build`, `--prepare-only` (base et comptes, sans lancer les processus),
 * `--no-web`. Arrêt : Ctrl+C (tous les processus sont arrêtés).
 *
 * @packageDocumentation
 */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { DEV_PORTS, buildDevEnv, loadOrCreateSecrets } from './env.js';
import { REPO_ROOT, ensureDatabase, migrate, prepareDevData, seedSynthetic } from './prepare.js';

const args = new Set(process.argv.slice(2));
/** Sortie de la console (CLI de développement). */
const out = (text: string) => void process.stdout.write(`${text}\n`);
const log = (msg: string) => out(`[dev:all] ${msg}`);

function pnpm(
  cmd: string[],
  env: Record<string, string>,
  name: string,
  quiet = false,
): ChildProcess {
  const child = spawn('pnpm', cmd, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  child.on('exit', (code, signal) => {
    if (!stopping && !(quiet && code === 0)) log(`${name} arrêté (code ${code ?? signal ?? '?'})`);
  });
  return child;
}

async function runToEnd(cmd: string[], env: Record<string, string>, name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    pnpm(cmd, env, name, true).on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${name} : code ${code}`)),
    );
  });
}

let stopping = false;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('dev:all interdit en production');
  const dataDir = path.join(REPO_ROOT, 'tools/dev/.data');
  const env = buildDevEnv({ dataDir, secrets: loadOrCreateSecrets(dataDir) }, process.env);

  if (!args.has('--skip-build') && !args.has('--prepare-only')) {
    log('construction des paquets (turbo)…');
    await runToEnd(
      [
        'turbo',
        'run',
        'build',
        '--filter=@biovigil/api^...',
        '--filter=@biovigil/worker^...',
        '--filter=@biovigil/web^...',
      ],
      env,
      'build',
    );
  }

  log('base de données : création, migrations, jeu synthétique…');
  if (await ensureDatabase(env.DATABASE_URL as string)) log('base créée');
  await migrate(env);
  await seedSynthetic(env);
  const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  const accounts = await prepareDevData(prisma, { issuer: env.DEV_OIDC_ISSUER_URL as string });
  await prisma.$disconnect();

  out('\nComptes de test (synthétiques, MFA simulée) :');
  for (const a of accounts) out(`  ${a.hint.padEnd(20)} ${a.roles.join(', ')}`);
  if (args.has('--prepare-only')) return;

  const issuer = await new DevOidcIssuer({
    clientId: env.OIDC_CLIENT_ID as string,
    clientSecret: env.OIDC_CLIENT_SECRET as string,
    port: DEV_PORTS.issuer,
  }).start();
  for (const a of accounts) {
    issuer.registerProfile(a.hint, {
      sub: a.subject,
      email: a.email,
      name: `${a.displayName} — ${a.roles.join(', ')}`,
    });
  }
  log(`émetteur OIDC de développement : ${issuer.issuer}`);

  const children = [
    pnpm(['--filter', '@biovigil/api', 'exec', 'tsx', 'src/main.ts'], env, 'API'),
    pnpm(['--filter', '@biovigil/worker', 'exec', 'tsx', 'src/main.ts'], env, 'travailleur'),
    ...(args.has('--no-web')
      ? []
      : [
          pnpm(
            ['--filter', '@biovigil/web', 'exec', 'next', 'dev', '-p', String(DEV_PORTS.web)],
            env,
            'web',
          ),
        ]),
  ];
  out(`
  Web       http://localhost:${DEV_PORTS.web}/fr/documents
  Connexion http://localhost:${DEV_PORTS.api}/api/v1/m0/auth/login
  Santé     http://localhost:${DEV_PORTS.api}/api/v1/health
  OpenAPI   http://localhost:${DEV_PORTS.api}/api/v1/openapi.json
`);
  const stop = () => {
    if (stopping) return;
    stopping = true;
    log('arrêt…');
    for (const c of children) c.kill('SIGTERM');
    void issuer.stop().finally(() => setTimeout(() => process.exit(0), 1_000));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error(`[dev:all] échec : ${error instanceof Error ? error.message : 'erreur'}`);
  process.exit(1);
});
