/**
 * Ligne de commande de l'outil de traçabilité.
 *
 * `generate` (étape CI « Matrice de traçabilité REQ ») :
 *   lit les specs et les tests, rapproche les rapports JUnit (`--junit <dossier>`), écrit
 *   `docs/validation/matrice.md`, `docs/validation/traceability/matrix.json` et `matrix.csv`,
 *   puis applique la barrière CI (code de sortie 1 en cas d'échec ; le fichier machine n'est
 *   alors pas réécrit, pour qu'une disparition reste détectée au passage suivant).
 *   Options : `--strict` (aucune dérogation : barrière de déploiement), `--no-write`,
 *   `--payload <dossier>` (corps de `POST /requirements/sync` et `/tests/sync`),
 *   `--prune-derogations` (retire les dérogations devenues inutiles, n'en ajoute jamais),
 *   `--init-derogations` (inscrit les lacunes actuelles au registre des dérogations ; à
 *   n'utiliser qu'au rapport initial, avec l'accord de l'AQ).
 *
 * `deploy-gate --api <url> --release <id>` : interroge `GET /api/v1/m7/releases/:id/gate`
 *   (jeton du compte de service dans `BIOVIGIL_GATE_TOKEN`) et échoue si `allowed=false`.
 *
 * @packageDocumentation
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './generate.js';
import { checkDeployGate } from './deploy-gate.js';

interface Args {
  command: string;
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[]): Args {
  const [command = 'generate', ...rest] = argv;
  const flags = new Map<string, string | true>();
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i] ?? '';
    if (!a.startsWith('--')) continue;
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags.set(a.slice(2), next);
      i += 1;
    } else {
      flags.set(a.slice(2), true);
    }
  }
  return { command, flags };
}

function str(flags: Map<string, string | true>, k: string): string | undefined {
  const v = flags.get(k);
  return typeof v === 'string' ? v : undefined;
}

/** Point d'entrée. Renvoie le code de sortie. */
export async function main(
  argv: string[],
  log: (m: string) => void = (m) => process.stdout.write(`${m}\n`),
  err = console.error,
): Promise<number> {
  const { command, flags } = parseArgs(argv);
  if (command === 'generate') {
    const junit = str(flags, 'junit');
    const root = str(flags, 'root');
    const payload = str(flags, 'payload');
    const res = await generate({
      ...(root ? { root } : {}),
      ...(junit ? { junitDir: junit } : {}),
      strict: flags.has('strict'),
      write: !flags.has('no-write'),
      initDerogations: flags.has('init-derogations'),
      pruneDerogations: flags.has('prune-derogations'),
    });
    const s = res.matrix.stats;
    log(
      `Matrice : ${s.reqTotal} REQ (${s.confirmed} confirmés) ; confirmés avec test ${s.confirmedWithAnyTest}/${s.confirmed} ; non couverts ${s.uncovered} (dérogations ${s.derogated}) ; tests ${res.matrix.tests.length}.`,
    );
    for (const w of res.gate.warnings.slice(0, 20)) log(`avertissement : ${w}`);
    if (res.gate.warnings.length > 20)
      log(`… ${res.gate.warnings.length - 20} autres avertissements`);
    if (payload) {
      mkdirSync(payload, { recursive: true });
      writeFileSync(
        path.join(payload, 'requirements-sync.json'),
        `${JSON.stringify(res.requirementsSync, null, 2)}\n`,
      );
      writeFileSync(
        path.join(payload, 'tests-sync.json'),
        `${JSON.stringify(res.testsSync, null, 2)}\n`,
      );
    }
    if (!res.gate.ok) {
      err(`Barrière de traçabilité en échec (${res.gate.failures.length}) :`);
      for (const f of res.gate.failures) err(`  - [${f.kind}] ${f.message}`);
      return 1;
    }
    log('Barrière de traçabilité : verte.');
    return 0;
  }
  if (command === 'deploy-gate') {
    const api = str(flags, 'api');
    const release = str(flags, 'release');
    if (!api || !release) {
      err('usage : deploy-gate --api <url> --release <id>');
      return 2;
    }
    const r = await checkDeployGate({
      apiUrl: api,
      releaseId: release,
      token: process.env.BIOVIGIL_GATE_TOKEN,
    });
    if (!r.allowed) {
      err(`Déploiement refusé : ${r.reasons.join(', ') || 'réponse invalide'}`);
      return 1;
    }
    log('Déploiement autorisé (barrière M7_RELEASE_GATE et M7_EFVP_BEFORE_GO_LIVE).');
    return 0;
  }
  err(`commande inconnue : ${command}`);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
