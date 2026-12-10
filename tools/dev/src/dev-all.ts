/**
 * `pnpm dev:all` — démarrage local de l'application complète (M0 à M7), données 100 %
 * synthétiques :
 *
 * 1. construction des paquets (sauf `--skip-build`) ;
 * 2. base `biovigil_dev` créée au besoin, migrations, jeu synthétique, jeu commun inter-modules
 *    (`seed/synthetic-cross` : comptes de service `svc_*`, licence RSD, référentiels de M2 et M3),
 *    catalogue des rôles ;
 * 3. jetons de développement des comptes de service (`tools/dev/.data/secrets.json`) et variables
 *    des modules (M1 à M7) ;
 * 4. émetteur OIDC de développement (`DevOidcIssuer`) : un compte par rôle, MFA simulée ;
 * 5. simulateur M6 (boucle locale ; canal Canada Vigilance du bac à sable) ;
 * 6. API et web (`next dev`), puis travailleur une fois l'API à l'écoute, activation signée du
 *    MedDRA fictif 29.1 (`pv_head`, si aucune version n'est active) et données de démonstration
 *    synthétiques par l'API (sauf `--no-demo`).
 *
 * Ports : `DEV_API_PORT` (4000), `DEV_WEB_PORT` (3000), `DEV_ISSUER_PORT` (4100), `DEV_SIM_PORT`
 * (4080). Options : `--skip-build`, `--prepare-only` (base et comptes, sans lancer les
 * processus), `--no-web`, `--no-demo`. Arrêt : Ctrl+C (tous les processus sont arrêtés).
 *
 * @packageDocumentation
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { seedDemoData } from './demo-data.js';
import { HttpSession } from './http-session.js';
import {
  buildDevEnv,
  devPorts,
  disabledIntegrations,
  loadOrCreateSecrets,
  resolveDevDataDir,
  saveSecrets,
} from './env.js';
import {
  DEV_MEDDRA_VERSION,
  REPO_ROOT,
  activateSyntheticMeddra,
  ensureDatabase,
  loadSyntheticMeddra,
  migrate,
  prepareDevData,
  seedSynthetic,
  seedSyntheticCross,
} from './prepare.js';
import { loadServiceAccounts, serviceAccountEnv } from './service-accounts.js';
import { ensureAs2Identities, startDevSimulator } from './simulator.js';

const args = new Set(process.argv.slice(2));
/** Sortie de la console (CLI de développement). */
const out = (text: string) => void process.stdout.write(`${text}\n`);
const log = (msg: string) => out(`[dev:all] ${msg}`);

/** Dossier git commun (extraction principale), `null` hors dépôt git. */
function gitCommonDir(): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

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

async function waitFor(url: string, timeoutMs = 240_000): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until && !stopping) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  return false;
}

let stopping = false;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('dev:all interdit en production');
  const dataDir = resolveDevDataDir({
    repoRoot: REPO_ROOT,
    gitCommonDir: gitCommonDir(),
    env: process.env,
  });
  log(`données locales : ${dataDir}`);
  const ports = devPorts(process.env);
  const secrets = loadOrCreateSecrets(dataDir);
  const env = buildDevEnv({ dataDir, secrets, ports }, process.env);
  const apiUrl = `http://localhost:${ports.api}`;

  if (
    !args.has('--skip-build') &&
    !args.has('--prepare-only') &&
    process.env.BIOVIGIL_DEV_ALL_BUILT !== '1'
  ) {
    log('construction des paquets (turbo)…');
    await runToEnd(
      [
        'turbo',
        'run',
        'build',
        '--filter=@biovigil/api^...',
        '--filter=@biovigil/worker^...',
        '--filter=@biovigil/web^...',
        '--filter=@biovigil/m6-simulator...',
      ],
      env,
      'build',
    );
  }

  log('base de données : création, migrations, jeux synthétiques…');
  if (await ensureDatabase(env.DATABASE_URL as string)) log('base créée');
  await migrate(env);
  await seedSynthetic(env);
  await seedSyntheticCross(env);
  const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  const accounts = await prepareDevData(prisma, { issuer: env.DEV_OIDC_ISSUER_URL as string });
  if (await loadSyntheticMeddra(prisma)) log('MedDRA fictif 29.1 chargé (codes 19999xxx)');
  // Comptes de service : jetons de développement (bouchon dev-stub) et variables des modules.
  const services = serviceAccountEnv(await loadServiceAccounts(prisma), apiUrl, process.env);
  await prisma.$disconnect();
  saveSecrets(dataDir, { ...secrets, serviceTokens: services.tokens });
  Object.assign(env, services.env);
  const as2 = ensureAs2Identities(dataDir);

  out('\nComptes de test (synthétiques, MFA simulée) :');
  for (const a of accounts) out(`  ${a.hint.padEnd(20)} ${a.roles.join(', ')}`);
  out(`Comptes de service : ${Object.keys(services.tokens).sort().join(', ')}`);
  out('Intégrations externes désactivées (volontaire, aucun appel sortant) :');
  for (const i of disabledIntegrations({ ...process.env, ...env })) out(`  - ${i}`);
  if (args.has('--prepare-only')) return;

  const issuer = await new DevOidcIssuer({
    clientId: env.OIDC_CLIENT_ID as string,
    clientSecret: env.OIDC_CLIENT_SECRET as string,
    port: ports.issuer,
  }).start();
  for (const a of accounts) {
    issuer.registerProfile(a.hint, {
      sub: a.subject,
      email: a.email,
      name: `${a.displayName} — ${a.roles.join(', ')}`,
    });
  }
  log(`émetteur OIDC de développement : ${issuer.issuer}`);
  const sim = await startDevSimulator({ files: as2, port: ports.sim, apiPort: ports.api });
  log(`simulateur M6 (bac à sable) : ${sim.cvpUrl}`);

  const children = [
    pnpm(['--filter', '@biovigil/api', 'exec', 'tsx', 'src/main.ts'], env, 'API'),
    ...(args.has('--no-web')
      ? []
      : [
          pnpm(
            ['--filter', '@biovigil/web', 'exec', 'next', 'dev', '-p', String(ports.web)],
            env,
            'web',
          ),
        ]),
  ];
  const stop = () => {
    if (stopping) return;
    stopping = true;
    log('arrêt…');
    for (const c of children) c.kill('SIGTERM');
    void Promise.allSettled([issuer.stop(), sim.close()]).finally(() =>
      setTimeout(() => process.exit(0), 1_000),
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  if (await waitFor(`${apiUrl}/api/v1/health`)) {
    // Le travailleur appelle l'API (tâches de M2 et M4) : démarré une fois l'API à l'écoute.
    children.push(
      pnpm(['--filter', '@biovigil/worker', 'exec', 'tsx', 'src/main.ts'], env, 'travailleur'),
    );
    // MedDRA fictif : activé par la signature de `pv_head` (parcours réel de M1, audité) pour
    // que les RSA de démonstration se compilent ; jamais si une autre version est active.
    try {
      const session = await new HttpSession(
        { apiUrl, webOrigin: `http://localhost:${ports.web}` },
        'pv_head',
      ).login();
      const state = await activateSyntheticMeddra(session, env);
      if (state === 'activated')
        log(`MedDRA fictif ${DEV_MEDDRA_VERSION} activé (signé par pv_head)`);
      if (state === 'other_active') log('MedDRA : une autre version est active (inchangée)');
    } catch (error) {
      log(`MedDRA fictif non activé : ${error instanceof Error ? error.message : 'erreur'}`);
    }
    if (!args.has('--no-demo')) {
      try {
        const summary = await seedDemoData({ apiUrl, env });
        log(`données de démonstration (SYNTHÉTIQUE) : ${summary.join(' ; ')}`);
      } catch (error) {
        log(
          `données de démonstration incomplètes : ${error instanceof Error ? error.message : 'erreur'}`,
        );
      }
    }
    out(`
  Web        http://localhost:${ports.web}/fr
  Connexion  ${apiUrl}/api/v1/m0/auth/login
  Santé      ${apiUrl}/api/v1/health
  OpenAPI    ${apiUrl}/api/v1/openapi.json
  Simulateur ${sim.cvpUrl}
  Guide      docs/DEMARRAGE_LOCAL.md
`);
    log('prêt');
  } else if (!stopping) {
    log(`API injoignable sur ${apiUrl}`);
  }
}

main().catch((error: unknown) => {
  console.error(`[dev:all] échec : ${error instanceof Error ? error.message : 'erreur'}`);
  process.exit(1);
});
